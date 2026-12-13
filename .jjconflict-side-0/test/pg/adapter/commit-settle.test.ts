/**
 * A write's doubted COMMIT is settled before its call learns anything of it (packages/grizzle/src/adapter/wire/
 * settle.ts): from a session of its own, as the pool's login itself, the flight's backend is ended while it holds its
 * xid and the xid's status read, and a commit is then proved replicated by a barrier commit, so no caller reads the
 * database back while the backend can still commit or become visible.
 *
 * Each case: a fresh clone of one mutable relation, its login installed as grizzle installs it (NOINHERIT, no grant
 * beyond grizzle's own), a pool of two sessions; a leased session stands as the flight's backend, held as the case says,
 * and its doubt is settled by its own Settle, the pool's:
 *
 * - `open`: a transaction holding an xid, idle, as a backend holds a COMMIT it has not read: rolledBack, its backend
 *   exited and the xid aborted;
 * - `committed`: its transaction committed: committed, the barrier's commit clean, the backend never signalled;
 * - `unseen`: as `open`, the xid unknown to the settle: inDoubt `ended`, the backend exited, so a read back decides;
 * - `foreign pid`: as `open`, the settle naming the database owner's backend, a role the login holds no privileges of, which it may not signal: inDoubt
 *   `refused` (42501), naming a grant, the backend running and the xid in progress, never a guess;
 * - `barrier revoked`: as `committed`, pg_logical_emit_message's EXECUTE revoked from PUBLIC: inDoubt `refused`,
 *   naming the barrier's grant.
 *
 * Not provoked here: a SIGTERM during SyncRepWaitForLSN, which needs a cluster with a synchronous standby named; by
 * REL_19_0 src/backend/replication/syncrep.c the wait ends on ProcDiePending with the commit kept, and xact.c
 * CommitTransaction then runs ProcArrayEndTransaction, so the xid settles `committed`, as `committed` here.
 *
 * Oracle: the specification, read off the Settlement, pg_stat_activity and pg_xact_status as the cluster's owner reads
 * them. Box, exhausted: the five holds. Features: each.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	heldGen,
	runSettled,
	type SettleFeature,
	settleTemplate
} from "#test/pg/adapter/commit-settle.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A doubted COMMIT is settled to its fate, or to the doubt it leaves, and its backend can commit nothing after. */
export const aDoubtedCommitSettlesToItsFateOnceItsBackendCanCommitNothingMore = property.exhaust(
	finite(heldGen),
	{
		needs: { fixture: Substrate.fresh(settleTemplate) },
		situations: [
			"settled open",
			"settled committed",
			"settled unseen",
			"settled foreign pid",
			"settled barrier revoked"
		] satisfies ReadonlyArray<Reached<SettleFeature>>,
		check:
			({ fixture }, c: Case<SettleFeature>) =>
			(held) =>
				fixture.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(runSettled(taken, held, c), Substrate, taken.substrate)
					),
					Effect.scoped
				),
		oracle: {
			kind: "specification",
			name: "the Settlement, the flight's backend's standing in pg_stat_activity and its xid's in pg_xact_status"
		},
		box: "a flight's backend holding an open transaction, a committed one, an open one whose xid the settle never saw, the owner's backend, and a committed one whose barrier the server refuses",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/runtime/settle.ts",
				original:
					'\t\t"THEN pg_catalog.pg_terminate_backend($2::pg_catalog.int4, $3::pg_catalog.int8) ELSE false END)::pg_catalog.text,",\n',
				replacement:
					'\t\t"THEN ($2::pg_catalog.int4 IS NULL AND $3::pg_catalog.int8 IS NULL) ELSE false END)::pg_catalog.text,",\n',
				why: "The settle reads the xid's status without ending its backend: an open transaction stays in progress, so the doubt is never settled and a COMMIT the backend still holds can commit after the caller read back."
			},
			{
				file: "packages/grizzle/src/adapter/wire/settle.ts",
				original: "\t\t\t\t\treturn barrierSettled(session, deadline, transactionTimeout)\n",
				replacement: "\t\t\t\t\treturn Effect.succeed(committed)\n",
				why: "A commit is reported replicated on its status alone: a barrier the server refuses, or a sync-rep wait the settle's own SIGTERM cut, would read as a durable commit."
			}
		]
	}
)
