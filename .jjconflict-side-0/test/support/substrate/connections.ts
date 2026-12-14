import type { Family } from "@bjornpagen/testing/pg"
import { processors } from "@bjornpagen/testing/workers"

/**
 * The most sessions a test's pool holds at once (PoolBounds.max): one for each CPU the run may keep busy, its CPU
 * allowance (@bjornpagen/testing/workers processors), the one source of every width a run takes. The local cluster runs
 * on the same CPUs, so more statements at once than the run may keep busy only queue for them, and a call past the
 * pool's sessions waits for one.
 */
export const testPoolMax: number = processors

/**
 * What holds connections on the cluster, as a budget counts it (budget.ts ConnectionBudget) and as its refusal names
 * it: `session`, one connection test support opens and sees close (a session of test/support/pg.ts, a socket of a
 * transport, a psql writer, a superuser's client), by its label; or `granted`, `width` connections set aside at once for
 * a holder that opens its own where no budget sees them (a child process's place, shared.ts lend; a command line's
 * run, pg/cli/support.ts commandConnections; the sessions a test opens over a Unix socket, which grizzle opens itself).
 */
export type Holder =
	| Readonly<{ kind: "session"; label: string }>
	| Readonly<{ kind: "granted"; label: string; width: number }>

/** The connections `holder` holds at most at once, the one count every draw of a budget takes: a session's one, a grant's width. */
export const connectionsOf = (holder: Holder): number =>
	holder.kind === "session" ? 1 : holder.width

/**
 * The connections one worker's budget grants on its member (budget.ts ConnectionBudget, test/support/runner.ts
 * WorkerBudgets), of the member's `admitted`, the connections it admits of its users (max_connections less the slots
 * PostgreSQL reserves, read from the server as the worker first reaches it), and the run's `workers`, spread over the
 * members of `family`: the member's share of them, floored.
 *
 * The invariant it keeps: every connection a worker opens on its member draws from the worker's one budget there as it
 * opens, the toolchain's owner and builder sessions, every substrate's own, its held clones', a case's pools, sessions,
 * psql writers and superuser clients alike, and each grant set aside for what opens its own (Holder `granted`); and the
 * budgets of the workers a member serves together grant no more than it admits. So the cluster is never oversubscribed,
 * and no count of a holder's sessions is guessed beside a pool's: a connection past the budget is a defect at the asker,
 * which the refusal names with every holder that held the budget (budget.ts ConnectionBudgetExhausted). Where the
 * budget was a guess, one pool and the few sessions a worker was thought to hold (testPoolMax and two), each holder it
 * did not count rode that guess's slack, and a case past it died: a world's stored read asking for a ninth connection
 * beside the worker's owner, its substrate's admin and observer, a psql writer and four sessions of its pools
 * (test/schedules/worlds/fence.test.ts), and a fresh installation's owner beside the worker's owner, its substrate's
 * admin, owner, writer, reader and closed codes owner and two sessions of its pools (test/pg/closed/row-renames.test.ts),
 * each ConnectionBudgetExhausted at 8 on 2026-12-07.
 *
 * @limitKind derived
 * @owner grizzle's network test tier (test/support/substrate/connections.ts)
 * @unit connections
 * @scope the client backends one test worker holds on one member at once, every opener of the worker drawing from it
 * @derivation a member admits `admitted` connections of its users and serves ⌈workers / members⌉ of a run's workers,
 *   members one for a family of one and ⌈workers / workersPerMember⌉ for a spread one, worker i on member i mod their
 *   count: the toolchain's own sizing of a member (@bjornpagen/testing/pg settings.ts membersOf and shareOf, which its
 *   package does not export), stated again here as its second implementation, so the share's budgets together hold at
 *   most what the member admits
 * @from the member's max_connections, superuser_reserved_connections and reserved_connections (PostgreSQL 19.0, read
 *   where the budget is made), and pg.config.ts's family
 */
export const workerConnections = (admitted: number, family: Family, workers: number): number => {
	const members = family.kind === "one" ? 1 : Math.ceil(workers / family.workersPerMember)
	return Math.floor(admitted / Math.ceil(workers / members))
}
