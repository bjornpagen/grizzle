/**
 * What a refused migrate reports the server said (adapter/migrate/errors.ts MigrateError.server, which cli/run.ts
 * renderMigrateError prints as the SQLSTATE, the constraint, DETAIL and HINT): every reason that holds a failure of the
 * server's carries that failure's report whole, whatever stage it stops at: the survey's, the session's role's, a
 * schema's owner's, apply lock's and ledger's reads, the drift check's read of the ledger, and the server's refusal of
 * the migration identity's startup, beside a file's statements.
 *
 * Box, exhausted: each such reason, holding one server report with every field it names, DETAIL and HINT among them.
 * Oracle: the specification: the report the reason holds, as it holds it.
 *
 * Features: each reason, by its tag.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { ConnectionLost, ServerError, StartupRefused, unsaid } from "#adapter/errors/failures.ts"
import {
	ConnectRefused,
	DriftUnchecked,
	LedgerUnread,
	LocksUnread,
	LockUnread,
	MigrateError,
	type MigrateReason,
	NamespaceUnread,
	OwnerUnread,
	RoleUnread,
	SurveyFailed
} from "#adapter/migrate/errors.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { parsedKey } from "#test/support/kernel/key.ts"

/** The reasons that hold a failure of the server's before any folder runs, and the drift check's read of the ledger. */
type Holder =
	| "ConnectRefused"
	| "SurveyFailed"
	| "LocksUnread"
	| "RoleUnread"
	| "OwnerUnread"
	| "LockUnread"
	| "LedgerUnread"
	| "NamespaceUnread"
	| "DriftUnchecked"

/** The server's report every reason holds: a refusal with DETAIL and HINT, which only the report carries. */
const report = new ServerError({
	sqlstate: sqlstates.insufficientPrivilege,
	message: "permission denied for table __grizzle_ledger",
	routine: unsaid,
	constraint: unsaid,
	schema: unsaid,
	table: unsaid,
	column: unsaid,
	dataType: unsaid,
	detail: { _tag: "Said", text: "the role holds no SELECT on the ledger" },
	hint: { _tag: "Said", text: "grant it, or connect as the schema's owner" }
})

/** The server ended the session with the report: a FATAL it closes the connection after. */
const ended = new ConnectionLost({ ended: { by: "server", error: report } })

const ledgerUnread = new LedgerUnread({ key: parsedKey("s"), failure: report })

/** Each reason, holding the report. */
const holders: readonly [
	readonly [Holder, MigrateReason],
	...Array<readonly [Holder, MigrateReason]>
] = [
	[
		"ConnectRefused",
		new ConnectRefused({
			role: "owner",
			target: { kind: "directTls", host: "db.example", port: 5432 },
			refusal: new StartupRefused({ error: report })
		})
	],
	["SurveyFailed", new SurveyFailed({ failure: ended })],
	["LocksUnread", new LocksUnread({ keys: [parsedKey("s")], failure: ended })],
	["RoleUnread", new RoleUnread({ failure: report })],
	["OwnerUnread", new OwnerUnread({ key: parsedKey("s"), failure: report })],
	["LockUnread", new LockUnread({ key: parsedKey("s"), failure: report })],
	["LedgerUnread", ledgerUnread],
	["NamespaceUnread", new NamespaceUnread({ what: "roles", failure: report })],
	["DriftUnchecked", new DriftUnchecked({ key: parsedKey("s"), failure: ledgerUnread })]
]

/** Every reason holding a failure of the server's reports it whole, DETAIL and HINT among it, whatever its stage. */
export const aRefusedMigrateReportsWhatTheServerSaidForEveryReasonThatHoldsTheServersFailure =
	property.exhaust(
		finite((source) => source.draw(element(holders))),
		{
			needs: {},
			box: "each reason that holds a failure of the server's before any folder runs, or the drift check's ledger read",
			situations: [
				"ConnectRefused",
				"SurveyFailed",
				"LocksUnread",
				"RoleUnread",
				"OwnerUnread",
				"LockUnread",
				"LedgerUnread",
				"NamespaceUnread",
				"DriftUnchecked"
			] satisfies ReadonlyArray<Reached<Holder>>,
			check:
				(_, c: Case<Holder>) =>
				([holder, reason]) =>
					Effect.sync(() => {
						c.note(holder)
						const server = new MigrateError({ reason }).server
						assert.deepEqual(
							server,
							{ by: "server", error: report },
							`${holder} reports the server's report it holds`
						)
					}),
			oracle: {
				kind: "specification",
				name: "the server's report each reason holds, as it holds it"
			},
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/migrate/errors.ts",
					original:
						'\t\t\tcase "LockUnread":\n\t\t\tcase "LedgerUnread":\n\t\t\tcase "StatementFailed":',
					replacement: '\t\t\tcase "LockUnread":\n\t\t\tcase "StatementFailed":',
					why: "A ledger the server refused to read reports no SQLSTATE, DETAIL or HINT, so the operator is told the read failed and never why."
				},
				{
					file: "packages/grizzle/src/adapter/migrate/errors.ts",
					original:
						'\trefusal._tag === "StartupRefused" ? { by: "server", error: refusal.error } : noServerReport',
					replacement: "\tnoServerReport",
					why: "The server's refusal of the migration identity's startup (28P01, 3D000, 53300) reports nothing of what the server said beside the message."
				},
				{
					file: "packages/grizzle/src/adapter/migrate/errors.ts",
					original:
						'\t\t\tcase "LedgerDamaged":\n\t\t\t\treturn noServerReport\n\t\t\tcase "LedgerUnread":\n',
					replacement:
						'\t\t\tcase "LedgerDamaged":\n\t\t\tcase "LedgerUnread":\n\t\t\t\treturn noServerReport\n',
					why: "A drift check whose ledger read the server refused reports no SQLSTATE, DETAIL or HINT."
				}
			]
		}
	)
