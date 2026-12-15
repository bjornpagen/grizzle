/**
 * A hub statement's failure, by its SQLSTATE: a code naming a catalog the statement was not prepared against (a drift
 * code: an undefined function, table or column, a changed plan, a statement name gone) is the engine's own fault, an
 * EngineFault naming the SQLSTATE, since the hub's login holds no fence that could confirm its installation migrated;
 * an installation without the hub's schema (3F000) stays Stale NotInstalled.
 *
 * Oracle: the specification, packages/run's rule that only a fence's confirmation makes a failure Stale.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { hubFailed } from "#run/hub.ts"
import type { ServerFailure } from "#run/pg.ts"
import { type KnownSqlState, SqlStateCode } from "#run/sqlstate.ts"

const failure = (code: KnownSqlState): ServerFailure => ({
	tag: "Server",
	code: { tag: code },
	target: { tag: "None" },
	detail: "",
	message: "the server's message"
})

const driftCodes = [
	SqlStateCode.FeatureNotSupported,
	SqlStateCode.InvalidSqlStatementName,
	SqlStateCode.DuplicatePreparedStatement,
	SqlStateCode.UndefinedFunction,
	SqlStateCode.UndefinedTable,
	SqlStateCode.UndefinedColumn,
	SqlStateCode.InternalError
] as const

export const aHubDriftCodeIsAnEngineFaultAndAMissingSchemaIsNotInstalled = property.exhaust(
	finite((source) => source.draw(element([SqlStateCode.InvalidSchemaName, ...driftCodes]))),
	{
		box: "every drift SQLSTATE and the missing hub schema's, as a hub statement's failure",
		needs: {},
		situations: [],
		check: () => (code) =>
			Effect.sync(() => {
				const e = hubFailed(failure(code))
				if (code === SqlStateCode.InvalidSchemaName) {
					assert.ok(
						e._tag === "Stale" && e.reason === "NotInstalled",
						"a missing hub schema is Stale NotInstalled"
					)
				} else {
					assert.ok(
						e._tag === "EngineFault" && e.sqlstate === code,
						`${code} is an EngineFault naming it, never Stale`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "packages/run: only a fence's confirmation makes a failure Stale"
		},
		kept: [],
		kills: [
			{
				file: "packages/run/src/hub.ts",
				original:
					"\t\t\treturn new EngineFault({ sqlstate: sqlStateText(failure.code), message: failure.message })\n",
				replacement: '\t\t\treturn new Stale({ reason: "Migrated" })\n',
				why: "A hub drift code reads as a migrated installation, unconfirmed, for what may be grizzle's own bug."
			}
		]
	}
)
