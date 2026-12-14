/**
 * A fresh slot stands only once every transaction before its position is one a read sees (packages/grizzle/src/adapter/
 * live/leader.ts armed). PostgreSQL 19 can make a logical slot while a transaction it counts committed is still in the
 * proc array: one that begins after the slot's full snapshot is built and commits before its consistent point, still
 * held there (here by a synchronous standby that never answers). The slot never streams it, and a read made after the
 * slot stands does not see it, so a live read registered then would never see its change.
 *
 * The case runs a PostgreSQL 19 server of its own, in its scratch directory, with wal_level logical and
 * synchronous_standby_names naming an absent standby, so only its own sessions wait on it: O holds a transaction id,
 * which the arming slot's making waits on; O2 takes one; O ends, so the making waits on O2 (its full snapshot); T writes
 * (a drawn update, insert or delete) and commits, its COMMIT flushed and held in SyncRep; O2 ends, and the arming slot is made with T counted
 * committed and still running. Arming then reads snapshots until one shows T, which it can only once T leaves the proc
 * array: once the arming has read at least twice, or copied, T's wait is cancelled, and T becomes visible.
 *
 * Property: when the arming copies its slot to the installation's, a fresh read sees T's write.
 *
 * Oracle: PostgreSQL's MVCC, a read's own snapshot, at the copy.
 *
 * Features: the held commit an update, an insert, or a delete.
 */
import { assert } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Scratch } from "@bjornpagen/testing/resources"
import { Effect, Fiber, Option } from "effect"
import * as Pg from "pg"
import { armed, type ArmIo, snapshotOf } from "#adapter/live/leader.ts"
import { admittedIdentifier } from "#compiler/core/identity.ts"
import { servedLiveOf } from "#compiler/plan/common.ts"
import { armingSlotOf, slotCommand } from "#compiler/plan/runtime.ts"
import { pgPin } from "#test/support/env.ts"
import { run, runOptions } from "#test/support/process.ts"

/** The held commit's write: a row changed, a row added, or a row removed. */
type Write = "an update" | "an insert" | "a delete"

const writeGen: Gen<Write> = (source) =>
	source.draw(element(["an update", "an insert", "a delete"] as const))

/** The held transaction's statement for `write`, and the table a read sees once it commits (tableNow). */
const heldWrite = (write: Write): { readonly sql: string; readonly after: string } => {
	switch (write) {
		case "an update":
			return { sql: "UPDATE t SET v = '1' WHERE k = 'a'", after: "a=1" }
		case "an insert":
			return { sql: "INSERT INTO t VALUES ('b', '1')", after: "a=0,b=1" }
		case "a delete":
			return { sql: "DELETE FROM t WHERE k = 'a'", after: "" }
	}
}

/** One of the pin's PostgreSQL programs run to its end, or the case dies with what it said. */
const program = (name: string, args: ReadonlyArray<string>) =>
	Effect.flatMap(run(`${pgPin.prefix}/bin/${name}`, args, runOptions), (ran) =>
		ran.status === 0 ? Effect.void : Effect.die(`${name}: ${ran.stderr}`)
	)

/**
 * A server of the case's own in `dir`, its socket there, listening on no network, stopped with the case: logical
 * decoding on, and every commit of a session at synchronous_commit on held for a standby that never connects.
 */
const server = (dir: string) =>
	Effect.acquireRelease(
		program("initdb", ["-D", `${dir}/data`, "--auth=trust", "-U", "postgres", "--no-sync"]).pipe(
			Effect.andThen(
				program("pg_ctl", [
					"-D",
					`${dir}/data`,
					"-w",
					"-l",
					`${dir}/server.log`,
					"-o",
					`-c listen_addresses='' -k ${dir} -c wal_level=logical -c fsync=off -c synchronous_standby_names=absent`,
					"start"
				])
			),
			Effect.as(dir)
		),
		() => Effect.ignore(program("pg_ctl", ["-D", `${dir}/data`, "-m", "immediate", "stop"]))
	)

const client = (host: string, extra: Pg.ClientConfig) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const c = new Pg.Client({ host, user: "postgres", database: "postgres", ...extra })
			return c.connect().then(() => c)
		}),
		(c) => Effect.promise(() => c.end().catch(() => undefined))
	)

/** The table as a fresh read sees it: `k=v` of each row, by k, joined by commas. */
const tableNow = "SELECT coalesce(string_agg(k || '=' || v, ',' ORDER BY k), '') FROM t"

const rowsOf = (c: Pg.Client, text: string, values: ReadonlyArray<string>) =>
	Effect.promise(() =>
		c.query<Array<string>>({ text, values: [...values], rowMode: "array" }).then((r) => r.rows)
	)

/** The first cell of the first row `text` answers. */
const cellOf = (c: Pg.Client, text: string, values: ReadonlyArray<string>) =>
	Effect.map(rowsOf(c, text, values), (rows) => rows[0]?.[0] ?? "")

/** When the arming copies, a fresh read sees every transaction the arming slot counted committed. */
export const aFreshSlotStandsOnlyOnceEveryCommitBeforeItIsOneAReadSees = property.exhaust(
	finite(writeGen),
	{
		needs: { dir: Scratch.dir },
		box: "the held commit an update, an insert or a delete: 3 cases",
		situations: ["an update", "an insert", "a delete"] satisfies ReadonlyArray<Reached<Write>>,
		check:
			({ dir }, c: Case<Write>) =>
			(write) =>
				Effect.scoped(
					Effect.gen(function* () {
						const scratch = yield* dir
						const host = yield* server(scratch)
						const admin = yield* client(host, {})
						yield* rowsOf(admin, "SET synchronous_commit = local", [])
						yield* rowsOf(
							admin,
							"CREATE TABLE t (k text PRIMARY KEY, v text NOT NULL); INSERT INTO t VALUES ('a', '0'); CREATE PUBLICATION p FOR TABLE t",
							[]
						)
						const served = servedLiveOf(
							admittedIdentifier<"schema">("public"),
							admittedIdentifier<"schema">("public"),
							{ kind: "source", tables: {} }
						)
						const slot = "s_live"
						const arming = armingSlotOf(slot)
						const counts = { reads: 0, copied: false }
						const seenAtCopy: { value: Option.Option<string> } = { value: Option.none() }
						const replicating: Pg.ClientConfig & { readonly replication: "database" } = {
							replication: "database"
						}
						const replication = yield* client(host, replicating)
						const session = yield* client(host, {})
						const io: ArmIo = {
							make: Effect.gen(function* () {
								yield* rowsOf(replication, served.arm.begin, [])
								yield* rowsOf(replication, slotCommand(served.arm.slot, arming), [])
								const exported = yield* rowsOf(replication, served.snapshot.sql, [])
								yield* rowsOf(replication, served.arm.commit, [])
								return snapshotOf(exported)
							}),
							shownNow: Effect.map(rowsOf(session, served.snapshot.sql, []), (rows) => {
								counts.reads += 1
								return snapshotOf(rows)
							}),
							copy: Effect.gen(function* () {
								const v = yield* cellOf(admin, tableNow, [])
								seenAtCopy.value = Option.some(v)
								yield* rowsOf(session, served.arm.copy.sql, [arming, slot])
								counts.copied = true
							})
						}
						const waitsOn = (xid: string) =>
							awaitFact(
								rowsOf(
									admin,
									"SELECT 1 FROM pg_locks WHERE locktype = 'transactionid' AND transactionid::text = $1 AND NOT granted",
									[xid]
								).pipe(
									Effect.map((rows) => (rows.length > 0 ? Option.some(undefined) : Option.none()))
								)
							)
						const o = yield* client(host, {})
						yield* rowsOf(o, "BEGIN", [])
						const oXid = yield* cellOf(o, "SELECT pg_current_xact_id()::text", [])
						const armingRun = yield* Effect.forkScoped(armed(io))
						yield* waitsOn(oXid)
						const o2 = yield* client(host, {})
						yield* rowsOf(o2, "BEGIN", [])
						const o2Xid = yield* cellOf(o2, "SELECT pg_current_xact_id()::text", [])
						yield* rowsOf(o, "ROLLBACK", [])
						yield* waitsOn(o2Xid)
						const t = yield* client(host, {})
						const tPid = yield* cellOf(t, "SELECT pg_backend_pid()::text", [])
						yield* rowsOf(t, "BEGIN", [])
						const held = heldWrite(write)
						yield* rowsOf(t, held.sql, [])
						const committed = yield* Effect.forkScoped(rowsOf(t, "COMMIT", []))
						yield* awaitFact(
							rowsOf(admin, "SELECT wait_event FROM pg_stat_activity WHERE pid = $1::int", [
								tPid
							]).pipe(
								Effect.map((rows) =>
									rows[0]?.[0] === "SyncRep" ? Option.some(undefined) : Option.none()
								)
							)
						)
						yield* rowsOf(o2, "ROLLBACK", [])
						yield* awaitFact(
							Effect.sync(() =>
								counts.reads >= 2 || counts.copied ? Option.some(undefined) : Option.none()
							)
						)
						yield* rowsOf(admin, "SELECT pg_cancel_backend($1::int)", [tPid])
						yield* Fiber.join(committed).pipe(Effect.ignore)
						yield* Fiber.join(armingRun)
						c.note(write)
						assert.deepEqual(
							seenAtCopy.value,
							Option.some(held.after),
							"at the copy, a fresh read sees the commit the arming slot counted committed"
						)
					})
				),
		oracle: { kind: "specification", name: "PostgreSQL's MVCC, a read's own snapshot at the copy" },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/live/leader.ts",
				original: "\t\tyield* shown\n",
				replacement: "",
				why: "The slot is copied as soon as it is made, CREATE then stands as before LIVE-5: a commit held in the proc array across the making is counted committed by the slot and never streamed, and a read made after the slot stands does not see it, so a live read registered then never sees its change."
			}
		]
	}
)
