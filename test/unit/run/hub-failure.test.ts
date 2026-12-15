/**
 * A hub statement's failure, by its SQLSTATE and the fence's diagnosis of the hub login's member: a code naming a
 * catalog the statement was not prepared against (a drift code: an undefined function, table or column, a changed
 * plan, a statement name gone) or an installation without the hub's schema (3F000) asks the diagnosis, and is Stale
 * only when the diagnosis confirms the installation no longer serves the member (Migrating, Migrated, NotInstalled);
 * where it still does (Behind), it is the engine's own fault, an EngineFault naming the SQLSTATE. Every other failure
 * is retried as Unavailable, no diagnosis asked.
 *
 * Oracle: the specification, packages/run's rule that only a fence's confirmation makes a failure Stale.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Exit, Option } from "effect"
import { hubFailureOf } from "#run/hub.ts"
import type { ServerFailure } from "#run/pg.ts"
import type { StaleReason } from "#run/program.ts"
import { diagnosisVerdict } from "#run/run.ts"
import { type KnownSqlState, SqlStateCode } from "#run/sqlstate.ts"

const failure = (code: KnownSqlState): ServerFailure => ({
	tag: "Server",
	code: { tag: code },
	target: { tag: "None" },
	detail: "",
	message: "the server's message"
})

const suspectCodes = [
	SqlStateCode.InvalidSchemaName,
	SqlStateCode.FeatureNotSupported,
	SqlStateCode.InvalidSqlStatementName,
	SqlStateCode.DuplicatePreparedStatement,
	SqlStateCode.UndefinedFunction,
	SqlStateCode.UndefinedTable,
	SqlStateCode.UndefinedColumn,
	SqlStateCode.InternalError
] as const

/** The SQLSTATEs that ask the fence's diagnosis, as the failures name them. */
const suspects: ReadonlyArray<KnownSqlState> = suspectCodes

const retriedCodes = [
	SqlStateCode.QueryCanceled,
	SqlStateCode.LockNotAvailable,
	SqlStateCode.FenceRefused,
	SqlStateCode.UniqueViolation,
	SqlStateCode.TooManyConnections
] as const

const reasons = [
	"Behind",
	"Migrating",
	"Migrated",
	"NotInstalled"
] as const satisfies ReadonlyArray<StaleReason>

/** A failure's SQLSTATE and the reason the fence's diagnosis answers. */
interface Case {
	readonly code: KnownSqlState
	readonly reason: StaleReason
}

const cases = Arr.appendAll(
	Arr.flatMap(suspectCodes, (code) => Arr.map(reasons, (reason): Case => ({ code, reason }))),
	Arr.map(retriedCodes, (code): Case => ({ code, reason: "Behind" }))
)

export const aHubDriftIsStaleOnlyWhenTheFenceConfirmsIt = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		box: "every drift SQLSTATE and the missing hub schema's under every diagnosis, and the retried classes",
		needs: {},
		situations: [],
		check:
			() =>
			({ code, reason }) =>
				Effect.sync(() => {
					const asked = hubFailureOf(failure(code))
					if (!Arr.contains(suspects, code)) {
						assert.ok(asked.tag === "Retried", `${code} is retried, no diagnosis asked`)
						return
					}
					if (asked.tag !== "Suspected") {
						return assert.fail(`${code} asks the fence's diagnosis`)
					}
					const error = diagnosisVerdict(asked.suspicion, reason).pipe(
						Effect.runSyncExit,
						Exit.findErrorOption
					)
					if (Option.isNone(error)) {
						return assert.fail(`${code} under ${reason} fails with a typed error`)
					}
					if (reason === "Behind") {
						assert.ok(
							error.value._tag === "EngineFault" && error.value.sqlstate === code,
							`${code} on an installation still serving the hub is an EngineFault naming it, never Stale`
						)
					} else {
						assert.ok(
							error.value._tag === "Stale" && error.value.reason === reason,
							`${code} confirmed ${reason} by the fence is Stale ${reason}`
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
				file: "packages/run/src/run.ts",
				original:
					"\t\t\t\t\treturn Effect.fail(\n\t\t\t\t\t\tnew EngineFault({ sqlstate: suspicion.sqlstate, message: suspicion.message })\n\t\t\t\t\t)\n",
				replacement: '\t\t\t\t\treturn Effect.fail(new Stale({ reason: "Migrated" }))\n',
				why: "A hub drift on an installation that still serves it reads as migrated, unconfirmed, for what is grizzle's own bug."
			},
			{
				file: "packages/run/src/hub.ts",
				original:
					"\tif (failure.code.tag === SqlStateCode.InvalidSchemaName) {\n\t\treturn drifted\n\t}\n",
				replacement: "",
				why: "A hub whose installation's schema is gone would retry for ever instead of asking the fence whether it is installed."
			}
		]
	}
)
