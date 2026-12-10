/**
 * A router in front of the server answers for queries the server may have run: once a write's COMMIT left whole, a
 * connection the router ends, with PlanetScale's failover report (FATAL 08006 "no primary available") or with no word,
 * is CommitLost, the transaction's fate unknown, which the apply reads as CommitUnknown (apply/run.ts) and the HTTP
 * door as `commitUnknown`, never retried as `unavailable`: a retry of a commit that landed would apply it twice
 * (wire/batch.ts failureAt connectionGone). Before anything reached the server, the router's 08006 at a session's
 * startup is a StartupRefused with 08006, which reads `unavailable`, `serverDown` (live/call-error.ts serverCauses).
 *
 * Each case makes a table on the cluster, then, as the owner, connects through a tap (test/support/wire-tap.ts):
 *
 * - after the server committed: the tap holds every byte from the server, the write (BEGIN, the fence's prologue, an
 *   INSERT, COMMIT) goes out whole, and once the row stands committed the tap ends the session with an 08006 report,
 *   FATAL or ERROR, or cuts it: the write is CommitLost, and its row stands;
 * - at startup: the tap's router answers the startup with FATAL 08006 and never reaches the server: StartupRefused
 *   with 08006.
 *
 * The 08006 after the server committed is the hazard: the FATAL lands at BEGIN's answer, the first the client waits
 * for, where it read as ConnectionLost, `unavailable`, though the server had committed.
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
import { nothingImmediate, oneShotStatement, runFramed, writeFrame } from "#adapter/wire/batch.ts"
import { connectSession } from "#adapter/wire/session.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { servedSession } from "#compiler/program/session.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { severances } from "#test/pg/adapter/commit-severed.dictionary.ts"
import { fenceSql, prologueIn } from "#test/support/flight/model.ts"
import { parsedConnection } from "#test/support/pg.ts"
import { until } from "#test/support/pg/adapter/support.ts"
import { sealSession } from "#test/support/session-seal.ts"
import { testSql } from "#test/support/sql.ts"
import { baseSubstrate, freshSchema, Substrate } from "#test/support/substrate/substrate.ts"
import { failoverTap, type Severance, tappedSession } from "#test/support/wire-tap.ts"

/** How the case's router ends the session (commit-severed.dictionary.ts). */
type Severed = (typeof severances)[number]

/** How the tap ends a session after the server committed: a report of 08006 at the case's severity, or none. */
const severanceOf = (severed: Exclude<Severed, "08006 at startup">): Severance => {
	switch (severed) {
		case "08006 after the server committed":
			return { kind: "report", severity: "FATAL", code: "08006", message: "no primary available" }
		case "08006 at ERROR after the server committed":
			return { kind: "report", severity: "ERROR", code: "08006", message: "no primary available" }
		case "cut after the server committed":
			return { kind: "cut" }
	}
}

/** A router's link lost after COMMIT left whole is a commit of unknown fate; its 08006 at startup a refusal that passes. */
export const aRoutersLostLinkAfterCOMMITLeftIsACommitOfUnknownFateAndIts08006AtStartupARefusal =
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
							connectSession({ ...connection, controls: servedSession })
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
					tapped.gate.hold(0, { kind: "any" })
					yield* tapped.gate.holding
					const write = yield* runFramed(
						sealed,
						writeFrame(prologueIn(raw), nothingImmediate, noAdvice),
						[oneShotStatement(testSql(`INSERT INTO ${table} ("k") VALUES (1)`), [])]
					).pipe(Effect.result, Effect.forkChild)
					yield* until(rows.pipe(Effect.map((n) => n === "1")))
					tapped.sever(severanceOf(severed))
					const ran = yield* Fiber.join(write)
					assert.ok(
						Result.isFailure(ran) && ran.failure._tag === "CommitLost",
						`a link lost after COMMIT left is a commit of unknown fate, not ${Formatter.format(ran)}`
					)
					const standing = yield* rows
					assert.equal(standing, "1", "the server's commit stands")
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
		box: "a router's 08006, FATAL or ERROR, or its cut after the server committed a write, and its 08006 at a session's startup",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: "\tif (commits && !cut && connectionGone(answer)) {\n",
				replacement:
					'\tif (commits && !cut && (answer._tag === "unanswered" || answer._tag === "failed" || (answer._tag === "terminated" && position.kind === "end"))) {\n',
				why: "Only a loss answering COMMIT itself is CommitLost, as before: the router's FATAL 08006 at BEGIN's answer, after the server committed, reads ConnectionLost, retried as unavailable, and the retry applies the write twice."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original:
					'\tanswer._tag !== "refused" ||\n\tsqlstateClass(answer.error.sqlstate) === sqlstateClass(sqlstates.connectionException)\n',
				replacement: '\tanswer._tag !== "refused"\n',
				why: "A router's 08006 at ERROR reads as the server's refusal of BEGIN, nothing committed, though the server had committed."
			}
		]
	})
