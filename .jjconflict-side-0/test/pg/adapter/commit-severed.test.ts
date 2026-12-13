/**
 * A router in front of the server answers for queries the server may have run: once a write's COMMIT left whole, a
 * connection the router ends, with PlanetScale's failover report (FATAL 08006 "no primary available"), with that report
 * at ERROR, or with no word, is CommitLost, the transaction's fate unknown, which the apply reads as CommitUnknown
 * (apply/run.ts) and the HTTP door as `commitUnknown`, never retried as `unavailable`: a retry of a commit that landed
 * would apply it twice (wire/batch.ts failureAt connectionGone). A write's COMMIT rides its statements' flight
 * (wire/batch.ts runEntered), so the server runs the whole transaction without waiting on its client: with every answer
 * held from the client, as an event loop too busy to read them holds them, the server has committed, and its backend
 * idles outside any transaction, holding no lock, never idle in transaction; the router's 08006 then is CommitLost, and
 * the row stands. Before anything reached the server, the router's 08006 at a session's startup is a StartupRefused
 * with 08006, which reads `unavailable`, `serverDown` (live/call-error.ts serverCauses).
 *
 * Each case makes a table on the cluster, then, as the owner, connects through a tap (test/support/wire-tap.ts):
 *
 * - after the server committed: the tap lets the answers of the write's statements (BEGIN, the fence's prologue, an
 *   INSERT) through and holds every byte after them, COMMIT's answer among them, and once the row stands committed the
 *   tap ends the session with an 08006 report, FATAL or ERROR, or cuts it: the write is CommitLost, and its row stands;
 * - with every answer held: the tap holds every byte from the server, so the client reads no answer of the write's
 *   flight, and once the row stands committed with the write's backend outside any transaction, holding no lock of
 *   the table, ends the session with FATAL 08006: the write is CommitLost, and its row stands;
 * - at startup: the tap's router answers the startup with FATAL 08006 and never reaches the server: StartupRefused
 *   with 08006.
 *
 * The 08006 at ERROR after the server committed is the hazard: answering COMMIT, it reads as the server's refusal of
 * COMMIT, nothing committed, though the server had committed.
 *
 * Oracle: the specification, read off the call's failure and the table's rows.
 *
 * Box, exhausted: the three severances. Features: each.
 */

import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Fiber, Formatter, Result } from "effect"
import pgDriver from "pg"
import {
	nothingImmediate,
	oneShotStatement,
	writeFrame,
	controlTexts
} from "#adapter/wire/batch.ts"
import { connectSession } from "#adapter/wire/session.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { servedSession } from "#compiler/program/session.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { severances } from "#test/pg/adapter/commit-severed.dictionary.ts"
import { framedNow } from "#test/support/deadline.ts"
import { fenceSql, prologueIn } from "#test/support/flight/model.ts"
import { parsedConnection, runAlone } from "#test/support/pg.ts"
import { until } from "#test/support/pg/adapter/support.ts"
import { sealSession } from "#test/support/session-seal.ts"
import { testSql } from "#test/support/sql.ts"
import { baseSubstrate, freshSchema, Substrate } from "#test/support/substrate/substrate.ts"
import { failoverTap, type Severance, tappedSession } from "#test/support/wire-tap.ts"

/** How the case's router ends the session (commit-severed.dictionary.ts). */
type Severed = (typeof severances)[number]

/** How the tap ends a session once its write's statements ran: a report of 08006 at the case's severity, or none. */
const severanceOf = (severed: Exclude<Severed, "08006 at startup">): Severance => {
	switch (severed) {
		case "08006 after the server committed":
		case "08006 with every answer held":
			return { kind: "report", severity: "FATAL", code: "08006", message: "no primary available" }
		case "08006 at ERROR after the server committed":
			return { kind: "report", severity: "ERROR", code: "08006", message: "no primary available" }
		case "cut after the server committed":
			return { kind: "cut" }
	}
}

/**
 * A write's transaction commits on the server however long its client takes to read the answers, idle in no
 * transaction meanwhile; a router's link lost once its flight left is a commit of unknown fate; its 08006 at startup a
 * refusal that passes.
 */
export const aWriteCommitsWhileItsAnswersAreHeldAndARoutersLostLinkAfterItsFlightLeftIsACommitOfUnknownFate =
	property.exhaust(finite(word(severances)), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: severances satisfies ReadonlyArray<Reached<Severed>>,
		check:
			({ substrate }, c: Case<Severed>) =>
			(severed) =>
				Effect.gen(function* () {
					c.note(severed)
					const s = yield* Substrate
					const owner = s.owner.role
					if (severed === "08006 at startup") {
						const tap = failoverTap(s.cluster)
						const connection = parsedConnection(
							{
								driver: pgDriver,
								transport: {
									...tap.transport,
									credential: { kind: "password", password: () => Effect.succeed(s.owner.password) }
								},
								database: s.database,
								roleSpace: { kind: "stems" }
							},
							owner
						)
						const refused = yield* Effect.flip(
							connectSession({ ...connection, controls: controlTexts(servedSession) })
						)
						assert.ok(
							refused._tag === "StartupRefused" && refused.error.sqlstate === "08006",
							`the router's 08006 refuses the startup, not ${refused.message}`
						)
						return
					}
					const raw = yield* s.schema(freshSchema)
					const table = `${quoteIdent(raw)}."p"`
					for (const { sql, params } of fenceSql(raw, owner)) {
						yield* s.admin.query(sql, params)
					}
					yield* s.admin.query(`CREATE TABLE ${table} ("k" int4 PRIMARY KEY)`, [])
					const rows = Effect.map(
						s.admin.queryValues(`SELECT count(*)::text FROM ${table}`, []),
						(r) => String(r[0]?.[0])
					)
					const tapped = yield* Effect.orDie(
						tappedSession({
							cluster: s.cluster,
							database: s.database,
							role: owner,
							password: s.owner.password
						})
					)
					const sealed = yield* Effect.orDie(sealSession(tapped.session, raw))
					const backend = yield* Effect.orDie(
						runAlone(
							sealed,
							oneShotStatement(testSql("SELECT pg_catalog.pg_backend_pid()::text"), [])
						)
					)
					/**
					 * The write's backend as the server reports it: its state, whether it holds the INSERT's lock on the table,
					 * which neither BEGIN nor the prologue takes, and the table's rows.
					 */
					const backendOf = Effect.map(
						s.admin.queryValues(
							`SELECT coalesce((SELECT a.state FROM pg_catalog.pg_stat_activity a WHERE a.pid = $1::int4), 'gone'), EXISTS (SELECT 1 FROM pg_catalog.pg_locks l WHERE l.pid = $1::int4 AND l.relation = $2::regclass AND l.mode = 'RowExclusiveLock')::text, (SELECT count(*)::text FROM ${table})`,
							[String(backend.rows[0]?.[0]), table]
						),
						(r) => ({ state: r[0]?.[0], locked: r[0]?.[1], rows: r[0]?.[2] })
					)
					/**
					 * The ReadyForQuery messages of the write's statements: BEGIN's, the prologue's two statements' and the
					 * INSERT's. Past them the next is COMMIT's, written with them.
					 */
					const opening = 1 + 2 + 1
					const before = severed === "08006 with every answer held"
					tapped.gate.hold(
						before ? 0 : opening,
						before ? { kind: "any" } : { kind: "type", type: "Z" }
					)
					if (before) {
						yield* tapped.gate.holding
					}
					const write = yield* framedNow(
						sealed,
						writeFrame(prologueIn(raw), nothingImmediate, noAdvice),
						[oneShotStatement(testSql(`INSERT INTO ${table} ("k") VALUES (1)`), [])]
					).pipe(Effect.result, (call) => Effect.forkChild(call, { startImmediately: true }))
					if (before) {
						yield* until(backendOf.pipe(Effect.map((seen) => seen.rows === "1")))
						const seen = yield* backendOf
						assert.deepEqual(
							seen,
							{ state: "idle", locked: "false", rows: "1" },
							"with every answer held from its client, the write committed and its backend idles outside any transaction, holding no lock"
						)
						tapped.sever(severanceOf(severed))
						const lost = yield* Fiber.join(write)
						assert.ok(
							Result.isFailure(lost) && lost.failure._tag === "CommitLost",
							`a link lost once the write's flight left is a commit of unknown fate, not ${Formatter.format(lost)}`
						)
						const committed = yield* rows
						assert.equal(committed, "1", "the server's commit stands")
						assert.notEqual(
							sealed.state(),
							"open",
							"the session whose link was lost is never used again"
						)
						return
					}
					yield* until(rows.pipe(Effect.map((n) => n === "1")))
					tapped.sever(severanceOf(severed))
					const severedWrite = yield* Fiber.join(write)
					assert.ok(
						Result.isFailure(severedWrite) && severedWrite.failure._tag === "CommitLost",
						`a link lost after COMMIT left is a commit of unknown fate, not ${Formatter.format(severedWrite)}`
					)
					const standing = yield* rows
					assert.equal(standing, "1", "the server's commit stands")
					assert.notEqual(
						sealed.state(),
						"open",
						"the session whose link was lost is never used again"
					)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "a router answers for queries the server may have run: the write's failure and the table's rows"
		},
		box: "a router's 08006, FATAL or ERROR, or its cut after the server committed a write, its 08006 while every answer of the write's flight is held, and its 08006 at a session's startup",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original:
					'\t\t\tconst { plan, sent } = yield* sendPlan(\n\t\t\t\tsession,\n\t\t\t\t[],\n\t\t\t\tprincipal,\n\t\t\t\tstatements,\n\t\t\t\ttransaction,\n\t\t\t\t"whole"\n\t\t\t)',
				replacement:
					'\t\t\tconst { plan, sent } = yield* sendPlan(\n\t\t\t\tsession,\n\t\t\t\t[],\n\t\t\t\tprincipal,\n\t\t\t\tstatements,\n\t\t\t\ttransaction,\n\t\t\t\t"opening"\n\t\t\t)',
				why: "A write's flight carries no COMMIT, which waits for its client: with every answer held, its transaction idles open holding its lock and nothing commits, the client's lag held as the server's."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original:
					'\t\tcase "refused":\n\t\t\treturn sqlstateClass(answer.error.sqlstate) === sqlstateClass(sqlstates.connectionException)\n',
				replacement: '\t\tcase "refused":\n\t\t\treturn false\n',
				why: "A router's 08006 at ERROR reads as the server's refusal of BEGIN, nothing committed, though the server had committed."
			}
		]
	})
