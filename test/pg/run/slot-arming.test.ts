/**
 * A fresh slot stands only once every transaction before its position is one a read sees (packages/run/src/live/
 * leader.ts arm). PostgreSQL 19 can make a logical slot while a transaction it counts committed is still in the proc
 * array: one that begins after the slot's full snapshot is built and commits before its consistent point, still held
 * there (here by a synchronous standby that never answers). Such a slot never streams it, and a read made once the slot
 * stands does not see it, so a watch subscribed then would never see its change (LIVE-5, reproduced on PostgreSQL 19).
 *
 * The case runs a PostgreSQL 19 server of its own, in its scratch directory, with wal_level logical and
 * synchronous_standby_names naming an absent standby, so only its own sessions wait on it, and builds the web login's
 * LiveLeader over it, which arms its slot: O holds a transaction id, which the arming slot's making waits on; O2 takes
 * one; O ends, so the making waits on O2 (its full snapshot); T writes (a drawn update, insert or delete) and commits,
 * its COMMIT flushed and held in SyncRep; O2 ends, and the arming slot is made with T counted committed and still
 * running. Once the leader's gate has read at least twice, T's wait is cancelled, and T becomes visible.
 *
 * Property: when the installation's slot first stands, T no longer waits in the proc array.
 *
 * Oracle: PostgreSQL's own record of T's backend (pg_stat_activity) at the moment pg_replication_slots first holds the
 * slot.
 *
 * Features: the held commit an update, an insert, or a delete.
 */
import { LiveLeader } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Scratch } from "@bjornpagen/testing/resources"
import { Effect, Fiber, Layer, Option, Stream, String as Str } from "effect"
import { ChildProcess } from "effect/process"
import * as Pg from "pg"
import { web } from "#run-fixtures/web.schema.g.js"

type Write = "an update" | "an insert" | "a delete"

const writeGen: Gen<Write> = (source) =>
	source.draw(element(["an update", "an insert", "a delete"] as const))

/** The held transaction's statement for `write`. */
const heldSql = (write: Write): string => {
	switch (write) {
		case "an update":
			return "UPDATE public.t SET v = '1' WHERE k = 'a'"
		case "an insert":
			return "INSERT INTO public.t VALUES ('b', '1')"
		case "a delete":
			return "DELETE FROM public.t WHERE k = 'a'"
	}
}

/** A program run to its end: its output, or the case dies with what it said. */
const program = (command: string, args: ReadonlyArray<string>) =>
	Effect.scoped(
		Effect.gen(function* () {
			const handle = yield* ChildProcess.make(command, args, { stdin: "ignore" })
			const [stdout, stderr, status] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			)
			return status === 0 ? stdout : yield* Effect.die(`${command}: ${stderr}`)
		})
	)

/**
 * A server of the case's own in `dir`, its socket there, listening on no network, stopped with the case: logical
 * decoding on, and every commit of a session at synchronous_commit on held for a standby that never connects.
 */
const server = (dir: string) =>
	Effect.acquireRelease(
		Effect.gen(function* () {
			const bindir = yield* program("pg_config", ["--bindir"])
			const bin = Str.trim(bindir)
			yield* program(`${bin}/initdb`, [
				"-D",
				`${dir}/data`,
				"--auth=trust",
				"-U",
				"postgres",
				"--no-sync"
			])
			yield* program(`${bin}/pg_ctl`, [
				"-D",
				`${dir}/data`,
				"-w",
				"-l",
				`${dir}/server.log`,
				"-o",
				`-c listen_addresses='' -k ${dir} -c wal_level=logical -c fsync=off -c synchronous_standby_names=absent`,
				"start"
			])
			return bin
		}),
		(bin) =>
			Effect.ignore(program(`${bin}/pg_ctl`, ["-D", `${dir}/data`, "-m", "immediate", "stop"]))
	)

const client = (host: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const c = new Pg.Client({ host, user: "postgres", database: "postgres" })
			return c.connect().then(() => c)
		}),
		(c) => Effect.promise(() => c.end().catch(() => undefined))
	)

/** The first cell of the first row `text` answers. */
const cellOf = (c: Pg.Client, text: string, values: ReadonlyArray<string>) =>
	Effect.promise(() =>
		c
			.query<Array<string>>({ text, values: [...values], rowMode: "array" })
			.then((r) => r.rows[0]?.[0] ?? "")
	)

/** When the installation's slot first stands, every commit the arming slot counted is one a read sees. */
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
						c.note(write)
						const host = yield* dir
						yield* server(host)
						const admin = yield* client(host)
						yield* cellOf(admin, "SET synchronous_commit = local", [])
						yield* cellOf(
							admin,
							"CREATE TABLE public.t (k text PRIMARY KEY, v text NOT NULL); INSERT INTO public.t VALUES ('a', '0'); CREATE PUBLICATION grizzle_qti FOR TABLE public.t",
							[]
						)
						const waitsOn = (xid: string) =>
							awaitFact(
								cellOf(
									admin,
									"SELECT count(*)::text FROM pg_locks WHERE locktype = 'transactionid' AND transactionid::text = $1 AND NOT granted",
									[xid]
								).pipe(Effect.map((n) => (n === "0" ? Option.none() : Option.some(undefined))))
							)
						const o = yield* client(host)
						yield* cellOf(o, "SET synchronous_commit = local; BEGIN", [])
						const oXid = yield* cellOf(o, "SELECT pg_current_xact_id()::text", [])
						const leading = yield* LiveLeader.layer({
							login: web,
							connection: { host, user: "postgres", database: "postgres" }
						}).pipe(Layer.build, Effect.forkScoped)
						yield* waitsOn(oXid)
						const o2 = yield* client(host)
						yield* cellOf(o2, "SET synchronous_commit = local; BEGIN", [])
						const o2Xid = yield* cellOf(o2, "SELECT pg_current_xact_id()::text", [])
						yield* cellOf(o, "ROLLBACK", [])
						yield* waitsOn(o2Xid)
						const t = yield* client(host)
						const tPid = yield* cellOf(t, "SELECT pg_backend_pid()::text", [])
						yield* cellOf(t, "BEGIN", [])
						yield* cellOf(t, heldSql(write), [])
						const committed = yield* Effect.forkScoped(cellOf(t, "COMMIT", []))
						const tWait = cellOf(
							admin,
							"SELECT coalesce(wait_event, '') FROM pg_stat_activity WHERE pid = $1::int",
							[tPid]
						)
						yield* awaitFact(
							tWait.pipe(
								Effect.map((w) => (w === "SyncRep" ? Option.some(undefined) : Option.none()))
							)
						)
						yield* cellOf(o2, "ROLLBACK", [])
						const seen = { reads: new Set<string>(), cancelled: false }
						const atStand = yield* awaitFact(
							Effect.gen(function* () {
								const stands = yield* cellOf(
									admin,
									"SELECT count(*)::text FROM pg_replication_slots WHERE slot_name = 'grizzle_qti'",
									[]
								)
								if (stands !== "0") {
									const waiting = yield* tWait
									return Option.some(waiting)
								}
								const read = yield* cellOf(
									admin,
									"SELECT coalesce(max(query_start)::text, '') FROM pg_stat_activity WHERE query = 'SELECT pg_catalog.pg_current_snapshot()::text'",
									[]
								)
								if (read !== "") {
									seen.reads.add(read)
								}
								if (seen.reads.size >= 2 && !seen.cancelled) {
									seen.cancelled = true
									yield* cellOf(admin, "SELECT pg_cancel_backend($1::int)::text", [tPid])
								}
								return Option.none()
							})
						)
						yield* Fiber.join(committed).pipe(Effect.ignore)
						yield* Fiber.join(leading).pipe(Effect.ignore)
						assert.notEqual(
							atStand,
							"SyncRep",
							"when the slot first stands, the commit the arming slot counted is no longer held in the proc array"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "pg_stat_activity of the held commit when pg_replication_slots first holds the slot"
		},
		kept: [],
		kills: [
			{
				file: "packages/run/src/live/leader.ts",
				original: "\t\t\t\tarmed.covered = covers(shownAt, exported)\n",
				replacement: "\t\t\t\tarmed.covered = true\n",
				why: "The slot stands as soon as it is made, CREATE then stand as before LIVE-5: a commit held in the proc array across the making is counted committed by the slot and never streamed, and a watch subscribed then never sees its change."
			}
		]
	}
)
