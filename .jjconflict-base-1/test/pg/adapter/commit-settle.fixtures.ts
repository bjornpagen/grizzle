/** What commit-settle.test.ts reads: its schema, its template and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Duration, Effect, Layer, Result, String as Str } from "effect"
import { after } from "#adapter/deadline.ts"
import { readServedRole, servedSessions } from "#adapter/pool/served.ts"
import { Sla } from "#adapter/public/db.ts"
import type { ServedRole } from "#adapter/types/layer.ts"
import { oneShotStatement, rowsAlone, unbounded } from "#adapter/wire/batch.ts"
import type { Answer, SealedSession, Settlement } from "#adapter/wire/session.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import type { Generated } from "#test/support/install-migrate.ts"
import { sourcedDbLayer } from "#test/support/live-layer.ts"
import { clusterConnection, poolHolding } from "#test/support/pg.ts"
import { until } from "#test/support/pg/adapter/support.ts"
import { fixtureTemplate, openedIn } from "#test/support/pg/reads/support.ts"
import { testSql } from "#test/support/sql.ts"
import type { SubstrateCase } from "#test/support/substrate/substrate.ts"

const Note = relation("Note", { id: int4, n: int4 }, ["id"])

/** One mutable relation: the login the settle runs as is the one grizzle installs for it. */
const Notes = schema("settle", [Note], [mutable(Note), unit("Noted", { id: int4 })])

const programs = Object.freeze({
	put: ChangeSet.empty(Notes).put(Note, []),
	read: query(Notes).rule((r) => {
		const { n } = v(Note, "note")
		return r.match(Note, { id: param("id", int4), n }).find({ n })
	})
})

const settleInstall = Object.freeze({ label: "settle", programs })

/** Notes installed as `grizzle generate` drafts it: the template every case clones. */
export const settleTemplate = fixtureTemplate(import.meta, Notes, settleInstall)

/**
 * What the flight's backend holds when its doubt is settled (see commit-settle.test.ts):
 *
 * - `open`: a transaction with an xid, idle, as a backend is with its COMMIT not yet read;
 * - `committed`: its transaction committed;
 * - `unseen`: as `open`, the xid unknown to the settle;
 * - `foreign pid`: as `open`, the settle naming the database owner's backend, a role the login holds no privileges of, so it may not signal it (42501);
 * - `barrier revoked`: as `committed`, pg_logical_emit_message's EXECUTE revoked from PUBLIC, so the barrier is refused.
 */
type Held = "open" | "committed" | "unseen" | "foreign pid" | "barrier revoked"

export type SettleFeature = `settled ${Held}`

export const heldGen: Gen<Held> = (source) =>
	source.draw(element<Held>(["open", "committed", "unseen", "foreign pid", "barrier revoked"]))

const settleSla = Result.getOrThrow(Sla.parse(Duration.seconds(30)))

const poolOf = <R, P>(role: ServedRole<R, P, "transaction">) =>
	readServedRole<R, "transaction">(role, "transaction").pipe(
		Effect.fromResult,
		Effect.flatMap(servedSessions)
	)

/** The xid read every flight's xid step makes, assigning one (the case's own transaction has written nothing). */
const xidAssigned = testSql("SELECT pg_catalog.pg_current_xact_id()::text")

/**
 * `session` left in an open transaction holding an xid, as a flight's backend stands with its COMMIT unread: BEGIN and
 * the xid's read, one flight, its answers awaited; the xid.
 */
const openTransaction = (session: SealedSession): Effect.Effect<string> =>
	Effect.callback<string>((resume) => {
		const answers: Array<Answer> = []
		session.send(
			[
				{ _tag: "control", control: { kind: "begin", access: "readWrite", snapshot: "statement", tables: [] } },
				oneShotStatement(xidAssigned, [])
			],
			(index, answer) => {
				answers[index] = answer
			},
			() => {
				const answer = answers[1]
				resume(
					answer?._tag === "result"
						? Effect.succeed(String(answer.outcome.rows[0]?.[0]))
						: Effect.die(`the open transaction's xid read answered ${String(answer?._tag)}`)
				)
			},
			() => resume(Effect.die("the open transaction's flight was cut")),
			() => undefined
		)
	})

/**
 * One case on a fresh clone: the login's layer, a pool of two sessions; the flight's backend is a leased session of the
 * pool held as the case says, and its doubt is settled by that session's own Settle, the pool's (wire/settle.ts),
 * which runs on a session of its own as the login. The settlement and the backend's standing after it are the oracle.
 */
export const runSettled = (taken: SubstrateCase<Generated>, held: Held, c: Case<SettleFeature>) =>
	Effect.gen(function* () {
		const o = yield* openedIn(Notes, {}, settleInstall, taken)
		const substrate = taken.substrate
		const connection = clusterConnection(
			o.installed.cluster,
			o.installed.database,
			o.installed.as(o.server).password
		)
		const layer = sourcedDbLayer(o.installed, {
			...connection,
			pool: poolHolding(o.served.login, 2),
			login: o.served.login
		})
		const context = yield* Layer.build(layer)
		const app = o.served.login.roles.app
		const pool = (yield* poolOf(app).pipe(Effect.provideContext(context))).sessions.pool
		const session = yield* Effect.flatMap(after(settleSla), (deadline) =>
			pool.lease(deadline)
		).pipe(Effect.orDie)
		/** Whether pg_stat_activity lists `pid`, read by the cluster's owner. */
		const alive = (pid: number) =>
			substrate.admin
				.queryValues(
					"SELECT count(*)::text FROM pg_catalog.pg_stat_activity WHERE pid = $1::int4",
					[String(pid)]
				)
				.pipe(Effect.map((rows) => rows[0]?.[0] === "1"))
		const status = (xid: string) =>
			substrate.admin
				.queryValues("SELECT pg_catalog.pg_xact_status($1::pg_catalog.xid8)", [xid])
				.pipe(Effect.map((rows) => String(rows[0]?.[0])))
		/** A settlement as one text: its tag, and an inDoubt's standing. */
		const keyOf = (settlement: Settlement): string =>
			settlement._tag === "inDoubt" ? `inDoubt ${settlement.standing._tag}` : settlement._tag
		const settled = (expected: string, got: Settlement, why: string) =>
			assert.equal(
				keyOf(got),
				expected,
				`a doubt over a backend held ${held} settles ${expected}: ${why}`
			)
		switch (held) {
			case "open": {
				const xid = yield* openTransaction(session)
				const got = yield* session.settle({
					backendPid: session.backendPid,
					xid: { _tag: "assigned", xid }
				})
				settled("rolledBack", got, "its backend ended while it held the xid, which then aborted")
				const stands = yield* alive(session.backendPid)
				assert.equal(stands, false, "the settled backend has exited")
				const fate = yield* status(xid)
				assert.equal(fate, "aborted", "the xid stands aborted")
				break
			}
			case "committed": {
				const rows = yield* rowsAlone(session, oneShotStatement(xidAssigned, []), unbounded).pipe(
					Effect.orDie
				)
				const xid = String(rows[0]?.[0])
				const got = yield* session.settle({
					backendPid: session.backendPid,
					xid: { _tag: "assigned", xid }
				})
				settled("committed", got, "the xid committed and the barrier's own commit answered clean")
				const stands = yield* alive(session.backendPid)
				assert.equal(stands, true, "a backend whose xid had committed is never signalled")
				break
			}
			case "unseen": {
				yield* openTransaction(session)
				const got = yield* session.settle({
					backendPid: session.backendPid,
					xid: { _tag: "unseen" }
				})
				settled(
					"inDoubt ended",
					got,
					"with no xid, grizzle learns no fate, but the backend has exited"
				)
				const stands = yield* alive(session.backendPid)
				assert.equal(
					stands,
					false,
					"the backend is ended before the doubt is reported, so a read back is decisive"
				)
				break
			}
			case "foreign pid": {
				const xid = yield* openTransaction(session)
				const [owner] = yield* substrate.admin.queryValues(
					"SELECT pid::text FROM pg_catalog.pg_stat_activity WHERE usename = current_user AND backend_type = 'client backend' LIMIT 1",
					[]
				)
				const ownerPid = Number(owner?.[0])
				const got = yield* session.settle({ backendPid: ownerPid, xid: { _tag: "assigned", xid } })
				settled(
					"inDoubt refused",
					got,
					"the login may not signal the owner's backend (42501), and nothing is guessed"
				)
				assert.ok(
					got._tag === "inDoubt" &&
						got.standing._tag === "refused" &&
						Str.startsWith("GRANT ")(got.standing.grant),
					"the refusal names the grant that lets the login settle"
				)
				const stands = yield* alive(ownerPid)
				assert.equal(stands, true, "the refused backend still runs")
				const fate = yield* status(xid)
				assert.equal(fate, "in progress", "the xid the settle could not end is still running")
				break
			}
			case "barrier revoked": {
				yield* substrate.superuser(
					"REVOKE EXECUTE ON FUNCTION pg_catalog.pg_logical_emit_message(boolean, text, text, boolean) FROM PUBLIC"
				)
				const rows = yield* rowsAlone(session, oneShotStatement(xidAssigned, []), unbounded).pipe(
					Effect.orDie
				)
				const got = yield* session.settle({
					backendPid: session.backendPid,
					xid: { _tag: "assigned", xid: String(rows[0]?.[0]) }
				})
				yield* substrate.superuser(
					"GRANT EXECUTE ON FUNCTION pg_catalog.pg_logical_emit_message(boolean, text, text, boolean) TO PUBLIC"
				)
				settled("inDoubt refused", got, "a barrier the server refuses proves no replication")
				assert.ok(
					got._tag === "inDoubt" &&
						got.standing._tag === "refused" &&
						Str.includes("pg_logical_emit_message(boolean, text, text, boolean)")(
							got.standing.grant
						),
					"the refusal names the barrier's grant"
				)
				break
			}
		}
		yield* until(pool.state.pipe(Effect.map((state) => state.attempting === 0)))
		c.note(`settled ${held}`)
	}).pipe(Effect.scoped)
