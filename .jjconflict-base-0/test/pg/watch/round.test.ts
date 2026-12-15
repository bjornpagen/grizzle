/**
 * A watch hub's round reads exactly the change rows committed between its last snapshot and its own, on stock
 * PostgreSQL 19: rows of `<relation>__changed(xid xid8 DEFAULT pg_current_xact_id(), route…)`, appended by writers in
 * the statement of their change, and read by the round predicate
 *
 *   (xid >= pg_snapshot_xmax(S1) AND xid < pg_snapshot_xmax(S2) AND pg_visible_in_snapshot(xid, S2))
 *   OR xid IN (pg_snapshot_xip(S1) EXCEPT pg_snapshot_xip(S2))
 *
 * in one READ ONLY REPEATABLE READ transaction whose snapshot is S2, S1 the previous round's. Writers interleave
 * over several sessions: commits, aborts, savepoints rolled back or released (a subtransaction's row carries the
 * xid of the transaction it is part of), transactions that take an xid and append nothing, and writers held open
 * across many rounds. Every committed change row is delivered once, by one round, with every other row of its
 * transaction (no torn transaction), and no row of an aborted transaction or rolled-back savepoint is delivered.
 *
 * Oracle: the change relation itself once every writer has ended: its rows are exactly the committed appends.
 *
 * Features: the watch hub's round (the snapshot-diff predicate).
 */

import { assert } from "@bjornpagen/testing/assert"
import { array, constant, int, weighted } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, Record as Rec } from "effect"
import * as Pg from "pg"
import { roundRows } from "#test/pg/watch/round.fixtures.ts"

/** The writers the schedule interleaves. */
const writers = 4

type Action =
	| "append"
	| "takeXid"
	| "savepoint"
	| "rollbackToSavepoint"
	| "releaseSavepoint"
	| "commit"
	| "abort"
	| "round"

/**
 * What a schedule asks of one writer (or of the hub), weighed so a schedule appends often, ends most transactions by
 * a commit and still holds writers open across rounds.
 */
const actionGen = weighted<Action>([
	[3, constant("append")],
	[1, constant("takeXid")],
	[1, constant("savepoint")],
	[1, constant("rollbackToSavepoint")],
	[1, constant("releaseSavepoint")],
	[2, constant("commit")],
	[1, constant("abort")],
	[1, constant("round")]
])

interface Move {
	readonly writer: number
	readonly action: Action
}

/** A schedule: writers' moves and the hub's rounds, interleaved. */
const scheduleGen = array(
	(source): Move => ({
		writer: source.draw(int(0, writers - 1)),
		action: source.draw(actionGen)
	}),
	{ min: 1, max: 80 }
)

const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "watch-round",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const superuser = (member: PgMember, database: string): Pg.ClientConfig => ({
	host: member.socket,
	port: member.port,
	user: bootstrapSuperuser(),
	database,
	types: { getTypeParser: () => (text: string) => text }
})

const session = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client(superuser(member, database))
			return client.connect().then(() => client)
		}),
		(client) => Effect.promise(() => client.end())
	)

/** A statement's rows, every cell as its text. */
const rows = (
	client: Pg.Client,
	sql: string
): Effect.Effect<ReadonlyArray<ReadonlyArray<string>>> =>
	Effect.promise(() =>
		client
			.query({ text: sql, rowMode: "array" })
			.then((result) =>
				Arr.map(result.rows, (row: ReadonlyArray<unknown>) =>
					Arr.map(row, (cell) => (typeof cell === "string" ? cell : "NULL"))
				)
			)
	)

const run = (client: Pg.Client, sql: string): Effect.Effect<void> =>
	Effect.asVoid(rows(client, sql))

/** One writer's open transaction: none, or open with its savepoints' depth. */
type Open = { readonly kind: "idle" } | { readonly kind: "open"; readonly depth: number }

interface Delivered {
	readonly xid: string
	readonly k: string
	readonly round: number
}

/** The committed change rows are delivered once each, whole transactions per round, none other. */
export const aRoundDeliversExactlyTheTransactionsCommittedSinceTheLast = property.explore(
	scheduleGen,
	{
		needs: { db: Database.fresh(empty) },
		situations: [],
		check:
			({ db }) =>
			(schedule) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const hub = yield* session(clone.member, clone.name)
						for (const ddl of [
							"CREATE TABLE changed (xid xid8 NOT NULL DEFAULT pg_current_xact_id(), k int8 NOT NULL)",
							"CREATE INDEX changed_xid ON changed (xid)",
							"CREATE TABLE other (k int8 NOT NULL)"
						]) {
							yield* run(hub, ddl)
						}
						const clients = yield* Effect.all(
							Arr.makeBy(writers, () => session(clone.member, clone.name))
						)
						const opens: Array<Open> = Arr.makeBy(writers, (): Open => ({ kind: "idle" }))
						const delivered: Array<Delivered> = []
						const first = yield* rows(hub, "SELECT pg_current_snapshot()::text")
						const state = { previous: first[0]?.[0] ?? "none", round: 0, next: 0 }
						const round = Effect.gen(function* () {
							yield* run(hub, "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY")
							const now = yield* rows(hub, "SELECT pg_current_snapshot()::text")
							const got = yield* rows(hub, roundRows(state.previous))
							yield* run(hub, "COMMIT")
							for (const [xid, k] of got) {
								delivered.push({ xid: xid ?? "none", k: k ?? "none", round: state.round })
							}
							state.previous = now[0]?.[0] ?? "none"
							state.round += 1
						})
						const begun = (w: number, client: Pg.Client) =>
							opens[w]?.kind === "open"
								? Effect.void
								: Effect.map(run(client, "BEGIN"), () => {
										opens[w] = { kind: "open", depth: 0 }
									})
						for (const move of schedule) {
							const client = clients[move.writer]
							const open = opens[move.writer] ?? { kind: "idle" }
							if (client === undefined) {
								return assert.fail("a writer with no session")
							}
							const depth = open.kind === "open" ? open.depth : 0
							switch (move.action) {
								case "round":
									yield* round
									break
								case "append":
									yield* begun(move.writer, client)
									yield* run(client, `INSERT INTO changed (k) VALUES (${String(state.next)})`)
									state.next += 1
									break
								case "takeXid":
									yield* begun(move.writer, client)
									yield* run(client, "INSERT INTO other (k) VALUES (0)")
									break
								case "savepoint":
									if (open.kind === "open") {
										yield* run(client, `SAVEPOINT s${String(depth)}`)
										opens[move.writer] = { kind: "open", depth: depth + 1 }
									}
									break
								case "rollbackToSavepoint":
								case "releaseSavepoint":
									if (depth > 0) {
										const verb =
											move.action === "rollbackToSavepoint"
												? "ROLLBACK TO SAVEPOINT"
												: "RELEASE SAVEPOINT"
										yield* run(client, `${verb} s${String(depth - 1)}`)
										if (move.action === "rollbackToSavepoint") {
											yield* run(client, `RELEASE SAVEPOINT s${String(depth - 1)}`)
										}
										opens[move.writer] = { kind: "open", depth: depth - 1 }
									}
									break
								case "commit":
								case "abort":
									if (open.kind === "open") {
										yield* run(client, move.action === "commit" ? "COMMIT" : "ROLLBACK")
										opens[move.writer] = { kind: "idle" }
									}
									break
							}
						}
						for (const [w, client] of clients.entries()) {
							if (opens[w]?.kind === "open") {
								yield* run(client, "COMMIT")
							}
						}
						yield* round
						const committed = yield* rows(hub, "SELECT xid::text, k::text FROM changed")
						assertThat(
							Arr.map(delivered, (d) => `${d.xid}/${d.k}`),
							multisetOf(Arr.map(committed, ([xid, k]) => `${xid ?? "none"}/${k ?? "none"}`))
						)
						const roundsOf = Arr.groupBy(delivered, (d) => d.xid)
						for (const [xid, ofXid] of Rec.toEntries(roundsOf)) {
							assert.equal(
								Arr.dedupe(Arr.map(ofXid, (d) => d.round)).length,
								1,
								`transaction ${xid}'s rows are delivered by one round`
							)
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "the change relation once every writer has ended: exactly the committed appends"
		},
		kept: [],
		kills: [
			{
				file: "test/pg/watch/round.fixtures.ts",
				original: "OR xid IN (SELECT pg_snapshot_xip(",
				replacement:
					"OR xid IN (SELECT pg_snapshot_xip(pg_current_snapshot()) INTERSECT SELECT pg_snapshot_xip(",
				why: "A writer open at the last round and committed since holds an xid below that round's xmax: without the in-progress set its rows are never delivered."
			},
			{
				file: "test/pg/watch/round.fixtures.ts",
				original: "WHERE (xid >= pg_snapshot_xmax(",
				replacement: "WHERE (xid >= pg_snapshot_xmin(",
				why: "From the last round's xmin, a transaction committed before it but above its xmin is delivered twice."
			}
		]
	}
)
