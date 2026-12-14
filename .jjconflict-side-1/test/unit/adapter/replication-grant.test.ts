/**
 * The decoder login's replication right as migrate gives it (packages/grizzle/src/adapter/migrate/live.ts
 * grantReplicationRight), over a session of the test's own whose one step, the grant's DO block, fails as the case
 * draws it: the server's refusal of the block (42501, which the block raises where the migration identity may give
 * neither grant), the session lost by the transport or ended by the server, or pg's refusal of the query.
 *
 * - A grant that fails is DecoderUnreplicated carrying its failure, never discarding it: its failure is the one the
 *   session answered, and its server report, which its message states, is the server's where the server said
 *   anything (a refusal's report, or the report of a session it ended), none otherwise.
 *
 * Oracle: the specification, the failure the session answered.
 *
 * Features: a block refused, a session lost, a session ended by the server, pg's refusal.
 */
import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Result, String as Str } from "effect"
import { grantReplicationRight } from "#adapter/migrate/live.ts"
import type { MigrationSession } from "#adapter/migrate/session.ts"
import { parsedKey } from "#test/support/kernel/key.ts"
import { type GrantCase, grantCases } from "#test/unit/adapter/replication-grant.dictionary.ts"
import { grantFailureOf, reportOf } from "#test/unit/adapter/replication-grant.fixtures.ts"

/** A failed grant of the decoder's replication right is DecoderUnreplicated carrying its failure. */
export const aFailedGrantOfTheDecodersReplicationRightCarriesItsFailure = property.exhaust(
	finite(word(grantCases)),
	{
		box: "every way the grant's one step fails",
		needs: {},
		situations: grantCases satisfies ReadonlyArray<Reached<GrantCase>>,
		check: (_, c: Case<GrantCase>) => (drawn) =>
			Effect.gen(function* () {
				c.note(drawn)
				const failure = grantFailureOf(drawn)
				const session: MigrationSession = {
					installation: { database: "d", roles: { kind: "stems" } },
					apart: () => {
						switch (failure.kind) {
							case "answer":
								return Effect.succeed([Result.fail(failure.error)])
							case "flight":
								return Effect.fail(failure.error)
						}
					},
					alongside: () => Effect.die("the grant sends no step alongside a transaction"),
					transaction: () => Effect.die("the grant sends no transaction"),
					signIns: {
						signIn: () => Effect.die("the grant signs no login in"),
						copying: Effect.die("the grant opens no copying session")
					}
				}
				const error = yield* Effect.flip(
					grantReplicationRight(
						session,
						parsedKey("s"),
						{ kind: "decoder", role: "decoder" },
						"attribute"
					)
				)
				const reason = error.reason
				assert.ok(
					reason.failure === failure.error,
					"a failed grant is DecoderUnreplicated carrying the failure the session answered"
				)
				const report = reportOf(failure.error)
				assert.ok(
					report.by === "none" || Str.includes(report.error.message)(error.message),
					"its message states the server's report"
				)
				assert.deepEqual(error.server, report, "its server report is the server's")
			}),
		oracle: { kind: "specification", name: "the failure the session answered" },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/live.ts",
				original: "\t\treturn yield* unreplicated(refused.value.failure)\n",
				replacement: "\t\treturn yield* unreplicated(new DriverFailure())\n",
				why: "The block's refusal is read without its failure, as live.ts did, so the server's report is lost; the property fails."
			}
		]
	}
)
