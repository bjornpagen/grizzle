/**
 * The fix a refused command prints names what the refusal found wrong (cli/run.ts renderMigrateError and
 * renderCliError, the reason's fix of cli/refusals.ts migrateFix and cliFix), and its outcome what the database holds,
 * by the stage it stopped at: every reason whose fix a superuser makes on the server names the setting or the right it
 * found wanting; and a reason that stops at a stage beside reasons of other fixes is told its own, never theirs.
 *
 * Over drawn refusals of each such reason (refusalGen): the server's max_stack_depth below the default the pattern
 * limits were measured at, its block size other than the one grizzle's page bounds rest on, its wal_level minimal under a live source, a decoder login with no replication right once
 * every folder applied, and a lock table smaller than the apply's largest transaction's lock demand. Oracle: the specification each arm states beside its reason: the server's setting or the
 * role's right it names, and the outcome of the stage it stops at.
 *
 * Over each reason that shares its stage with reasons of other fixes (sharedGen), exhausted: a drift check's proofs
 * unrecorded after it found no drift, which applied every folder; a read before any folder that the server refused or
 * whose connection was lost, which shares its stage with a damaged ledger, another owner or another apply; a file's
 * COMMIT refused by its deferred laws, which shares its stage with a COMMIT whose answer never came; a file's transaction
 * whose connection was lost; an uninstall's; an unreadable draft input and a generated file past its size, which share
 * theirs with the migrations directory's and the compiler's refusals. Oracle: the specification: the words the fix of
 * what each found must hold, and what the database holds.
 */

import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import {
	characterOf,
	element,
	finite,
	type Gen,
	int,
	string,
	weighted
} from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { stackDepthRequired } from "#adapter/admission/expectation.ts"
import { ConnectionLost, ServerError, SocketFailed, unsaid } from "#adapter/errors/failures.ts"
import {
	type ApplyReason,
	BlockSizeMismatched,
	ConnectRefused,
	DecoderUnreplicated,
	DriftUnchecked,
	FileCommitRefused,
	LedgerDamaged,
	LedgerUnread,
	LocksUnread,
	LockUnread,
	MigrateError,
	LockTableShort,
	NamespaceUnread,
	OwnerUnread,
	ProofsUnrecorded,
	RecordFailed,
	StackTooShallow,
	StatementFailed,
	SurveyFailed,
	TransactionFailed,
	UninstallRefused,
	WalLevelMinimal
} from "#adapter/migrate/errors.ts"
import { CliError, DraftInputUnread, FileTooLarge } from "#cli/errors.ts"
import { migrateFix } from "#cli/refusals.ts"
import {
	type CommandStop,
	DriftStopped,
	type MigrateOutcome,
	MigrateStopped,
	RolesStopped,
	UninstallStopped
} from "#cli/report.ts"
import { malformedArtifact } from "#compiler/core/errors.ts"
import { blockSize } from "#compiler/core/page.ts"
import { type Sqlstate, sqlstates } from "#compiler/core/sqlstate.ts"
import { parsedKey } from "#test/support/kernel/key.ts"

/** A reason a superuser fixes on the server, by its tag. */
type ServerReason =
	| "StackTooShallow"
	| "BlockSizeMismatched"
	| "WalLevelMinimal"
	| "DecoderUnreplicated"
	| "LockTableShort"

/**
 * A refused migrate whose reason a superuser fixes on the server, beside the specification of it: the reason, what its
 * fix must name, the server's setting or the role's right it found wanting, and what the database holds when it stops.
 */
interface Refused {
	readonly error: MigrateError<ApplyReason>
	readonly found: ServerReason
	readonly names: string
	readonly outcome: MigrateOutcome
}

const lowercase = nonEmpty(Arr.fromIterable("abcdefghijklmnopqrstuvwxyz"), "lowercase letters")

/** A drawn PostgreSQL identifier for a schema or a role. */
const identifierGen: Gen<string> = string(characterOf(lowercase), { min: 1, max: 12 })

/**
 * Each reason a superuser fixes on the server, its fields drawn: a max_stack_depth below 2048 kB, a block size of 1 to
 * 32 kB other than 8 kB, a live source's schema
 * at wal_level minimal, or a decoder login and its schema left with no replication right.
 */
const refusalGen: Gen<Refused> = weighted<Refused>([
	[
		1,
		(source) => ({
			error: new MigrateError({
				reason: new StackTooShallow({
					observed: String(source.draw(int(64, 2047))),
					required: stackDepthRequired
				})
			}),
			found: "StackTooShallow",
			names: "max_stack_depth",
			outcome: "nothingRan"
		})
	],
	[
		1,
		(source) => ({
			error: new MigrateError({
				reason: new BlockSizeMismatched({
					observed: String(2 ** source.draw(element([10, 11, 12, 14, 15]))),
					required: blockSize
				})
			}),
			found: "BlockSizeMismatched",
			names: "block_size",
			outcome: "nothingRan"
		})
	],
	[
		1,
		(source) => ({
			error: new MigrateError({
				reason: new WalLevelMinimal({ key: parsedKey(`k${source.draw(identifierGen)}`) })
			}),
			found: "WalLevelMinimal",
			names: "wal_level",
			outcome: "nothingRan"
		})
	],
	[
		1,
		(source) => ({
			error: new MigrateError({
				reason: new DecoderUnreplicated({
					key: parsedKey(`k${source.draw(identifierGen)}`),
					role: source.draw(identifierGen),
					failure: refused
				})
			}),
			found: "DecoderUnreplicated",
			names: "REPLICATION",
			outcome: "noVerdict"
		})
	],
	[
		1,
		(source) => ({
			error: new MigrateError({
				reason: new LockTableShort({
					key: parsedKey(`k${source.draw(identifierGen)}`),
					at: { kind: "replay" },
					locks: source.draw(int(1, 100_000)),
					held: 1,
					table: {
						maxLocksPerTransaction: source.draw(int(10, 128)),
						maxConnections: source.draw(int(1, 100)),
						autovacuumWorkerSlots: 16,
						maxWorkerProcesses: 8,
						maxWalSenders: 10,
						maxPreparedTransactions: 0
					}
				})
			}),
			found: "LockTableShort",
			names: "max_locks_per_transaction",
			outcome: "nothingRan"
		})
	]
])

/** A refused migrate's fix names what its reason found wanting on the server, and its outcome what the database holds. */
export const aRefusedMigratesFixNamesTheServerSettingOrRightItsReasonFoundWanting =
	property.explore(refusalGen, {
		needs: {},
		situations: [
			"StackTooShallow",
			"BlockSizeMismatched",
			"WalLevelMinimal",
			"DecoderUnreplicated",
			"LockTableShort"
		] satisfies ReadonlyArray<Reached<ServerReason>>,
		check:
			(_, c: Case<ServerReason>) =>
			({ error, found, names, outcome }) =>
				Effect.sync(() => {
					c.note(found)
					const fix = migrateFix[error.fix]
					assert.ok(Str.includes(names)(fix), `${found}'s fix names no ${names}: ${fix}`)
					assert.equal(new MigrateStopped({ error }).outcome, outcome, `${found}'s outcome`)
				}),
		oracle: {
			kind: "specification",
			name: "the server's setting or the role's right each reason finds wanting, and what the database holds when it stops"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/errors.ts",
				original: '\t\tcase "WalLevelMinimal":\n\t\t\treturn "wal"',
				replacement: '\t\tcase "WalLevelMinimal":\n\t\t\treturn "stack"',
				why: "A minimal wal_level is told the stack depth's fix, to raise max_stack_depth, which the server already meets (edullm's IMPL-READALOUD on cluster 5441)."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/errors.ts",
				original: '\tDecoderUnreplicated: "replication",',
				replacement: '\tDecoderUnreplicated: "drift",',
				why: "A decoder login with no replication right stops at the drift stage, whose fix and outcome speak of a catalog that differs from the snapshot, where no drift check ran."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/errors.ts",
				original: '\t\tcase "LockTableShort":\n\t\t\treturn "locks"',
				replacement: '\t\tcase "LockTableShort":\n\t\t\treturn "stack"',
				why: "A lock table too small is told the stack depth's fix, to raise max_stack_depth."
			}
		]
	})

/** A reason that shares its stage with reasons of other fixes, by what it found, or with another command's outcomes. */
type Shared =
	| "ProofsUnrecorded"
	| "LedgerUnread refused"
	| "LedgerUnread lost"
	| "SurveyFailed"
	| "LocksUnread"
	| "OwnerUnread"
	| "LockUnread"
	| "NamespaceUnread"
	| "NamespaceUnread roles"
	| "FileCommitRefused"
	| "TransactionFailed"
	| "UninstallRefused"
	| "UninstallRefused in use"
	| "StatementFailed session held"
	| "DriftUnchecked damaged ledger"
	| "RecordFailed no ledger"
	| "ConnectRefused drift"
	| "ConnectRefused roles"
	| "DriftUnchecked drift"
	| "DraftInputUnread"
	| "FileTooLarge"

/**
 * A refused command of a shared stage, beside the words its fix must hold: a connecting command's, by the command that
 * stopped, with what the database holds, or the command line's own, which holds no outcome.
 */
type SharedRefusal = { readonly found: Shared; readonly names: string } & (
	| {
			readonly kind: "stop"
			readonly stop: CommandStop
			readonly outcome: CommandStop["outcome"]
	  }
	| { readonly kind: "cli"; readonly error: CliError }
)

/** The server's refusal of a read or a statement, a privilege the connecting role lacks. */
const refused = new ServerError({
	sqlstate: sqlstates.insufficientPrivilege,
	message: "permission denied",
	routine: unsaid,
	constraint: unsaid,
	schema: unsaid,
	table: unsaid,
	column: unsaid,
	dataType: unsaid,
	detail: unsaid,
	hint: unsaid
})

/** The server's refusal of a statement with `sqlstate` and `detail`. */
const serverError = (sqlstate: Sqlstate, detail: string | undefined) =>
	new ServerError({
		sqlstate,
		message: "refused",
		routine: unsaid,
		constraint: unsaid,
		schema: unsaid,
		table: unsaid,
		column: unsaid,
		dataType: unsaid,
		detail: detail === undefined ? unsaid : { _tag: "Said", text: detail },
		hint: unsaid
	})

/** A connection the transport lost under a query. */
const lost = new ConnectionLost({ ended: { by: "transport" } })

/** The migration identity's connection refused, its socket failing. */
const connectRefused = new ConnectRefused({
	role: "owner",
	target: { kind: "unixSocket", directory: "/run/postgresql", port: 5432 },
	refusal: new SocketFailed({ code: "ECONNREFUSED" })
})

const readRefused = "the server refused a read"
const connectionLost = "the connection was lost"

const stoppedBy = (
	found: Shared,
	stop: CommandStop,
	names: string,
	outcome: CommandStop["outcome"]
): SharedRefusal => ({ kind: "stop", found, stop, names, outcome })

/** `grizzle migrate` stopped for `reason`. */
const migrateStop = (reason: ApplyReason): CommandStop =>
	new MigrateStopped({ error: new MigrateError({ reason }) })

/** Each reason of a shared stage, once, by a command that raises it. */
const sharedRefusals: readonly [SharedRefusal, ...Array<SharedRefusal>] = [
	stoppedBy(
		"ProofsUnrecorded",
		migrateStop(new ProofsUnrecorded({ key: parsedKey("s"), failure: refused })),
		"records its proofs",
		"applied"
	),
	stoppedBy(
		"LedgerUnread refused",
		migrateStop(new LedgerUnread({ key: parsedKey("s"), failure: refused })),
		readRefused,
		"nothingRan"
	),
	stoppedBy(
		"LedgerUnread lost",
		migrateStop(new LedgerUnread({ key: parsedKey("s"), failure: lost })),
		connectionLost,
		"nothingRan"
	),
	stoppedBy(
		"SurveyFailed",
		migrateStop(new SurveyFailed({ failure: lost })),
		connectionLost,
		"nothingRan"
	),
	stoppedBy(
		"LocksUnread",
		migrateStop(new LocksUnread({ keys: [parsedKey("s")], failure: lost })),
		connectionLost,
		"nothingRan"
	),
	stoppedBy(
		"OwnerUnread",
		migrateStop(new OwnerUnread({ key: parsedKey("s"), failure: refused })),
		readRefused,
		"nothingRan"
	),
	stoppedBy(
		"LockUnread",
		migrateStop(new LockUnread({ key: parsedKey("s"), failure: refused })),
		readRefused,
		"nothingRan"
	),
	stoppedBy(
		"NamespaceUnread",
		new UninstallStopped({
			error: new MigrateError({ reason: new NamespaceUnread({ what: "roles", failure: refused }) })
		}),
		readRefused,
		"nothingDropped"
	),
	stoppedBy(
		"NamespaceUnread roles",
		new RolesStopped({
			error: new MigrateError({ reason: new NamespaceUnread({ what: "roles", failure: refused }) })
		}),
		readRefused,
		"unchanged"
	),
	stoppedBy(
		"FileCommitRefused",
		migrateStop(
			new FileCommitRefused({
				key: parsedKey("s"),
				folder: "1_f",
				file: "01-setup.sql",
				failure: refused,
				laws: []
			})
		),
		"fix the failing file",
		"resumes"
	),
	stoppedBy(
		"TransactionFailed",
		migrateStop(
			new TransactionFailed({
				key: parsedKey("s"),
				folder: "1_f",
				file: "01-setup.sql",
				failure: lost
			})
		),
		connectionLost,
		"resumes"
	),
	stoppedBy(
		"UninstallRefused",
		new UninstallStopped({
			error: new MigrateError({ reason: new UninstallRefused({ failure: lost }) })
		}),
		connectionLost,
		"nothingDropped"
	),
	stoppedBy(
		"ConnectRefused drift",
		new DriftStopped({ error: new MigrateError({ reason: connectRefused }) }),
		"the configuration's connection",
		"nothingChecked"
	),
	stoppedBy(
		"ConnectRefused roles",
		new RolesStopped({ error: new MigrateError({ reason: connectRefused }) }),
		"the configuration's connection",
		"unchanged"
	),
	stoppedBy(
		"DriftUnchecked drift",
		new DriftStopped({
			error: new MigrateError({
				reason: new DriftUnchecked({ key: parsedKey("s"), failure: lost })
			})
		}),
		connectionLost,
		"noVerdict"
	),
	stoppedBy(
		"UninstallRefused in use",
		new UninstallStopped({
			error: new MigrateError({
				reason: new UninstallRefused({ failure: serverError(sqlstates.objectInUse, undefined) })
			})
		}),
		"stop the leaders",
		"nothingDropped"
	),
	stoppedBy(
		"StatementFailed session held",
		migrateStop(
			new StatementFailed({
				key: parsedKey("s"),
				folder: "1_f",
				file: "01-setup.sql",
				statement: 1,
				failure: serverError(
					sqlstates.dependentObjectsStillExist,
					"function pg_temp_7.f(integer) depends on type s.t"
				),
				laws: []
			})
		),
		"end the session",
		"resumes"
	),
	stoppedBy(
		"DriftUnchecked damaged ledger",
		new DriftStopped({
			error: new MigrateError({
				reason: new DriftUnchecked({
					key: parsedKey("s"),
					failure: new LedgerDamaged({
						key: parsedKey("s"),
						error: malformedArtifact("ledger", ["row"], "a ledger row the apply runner writes")
					})
				})
			})
		}),
		"the ledger was changed by hand",
		"noVerdict"
	),
	stoppedBy(
		"RecordFailed no ledger",
		migrateStop(
			new RecordFailed({
				key: parsedKey("s"),
				at: { kind: "folder", folder: "1_f" },
				failure: serverError(sqlstates.undefinedTable, undefined)
			})
		),
		"creates its ledger",
		"resumes"
	),
	{
		kind: "cli",
		found: "DraftInputUnread",
		error: new CliError({
			reason: new DraftInputUnread({
				fault: {
					kind: "unread",
					input: "lockfile",
					failure: { path: "pnpm-lock.yaml", code: "EACCES", said: "permission denied" }
				}
			})
		}),
		names: "grizzle draft-key"
	},
	{
		kind: "cli",
		found: "FileTooLarge",
		error: new CliError({
			reason: new FileTooLarge({
				key: parsedKey("s"),
				file: "snapshot.json",
				bytes: 60_000_000,
				bound: 50_000_000
			})
		}),
		names: "smaller"
	}
]

/** The fix a refusal prints beneath it, by its reason. */
const fixText = (refusal: SharedRefusal): string => {
	switch (refusal.kind) {
		case "stop":
			return migrateFix[refusal.stop.error.fix]
		case "cli":
			return refusal.error.fix
	}
}

/**
 * A reason whose stage holds reasons of other fixes is told its own fix, and the outcome the stage it stops at leaves
 * under the command that stopped.
 */
export const aRefusalIsToldTheFixOfWhatItFoundNotTheFixOfAnotherReasonOfItsStage = property.exhaust(
	finite((source) => source.draw(element(sharedRefusals))),
	{
		needs: {},
		box: "each reason that shares its stage with reasons of other fixes, once, and the reasons two commands raise under each, each outcome its own command's",
		situations: [
			"ProofsUnrecorded",
			"LedgerUnread refused",
			"LedgerUnread lost",
			"SurveyFailed",
			"LocksUnread",
			"OwnerUnread",
			"LockUnread",
			"NamespaceUnread",
			"NamespaceUnread roles",
			"FileCommitRefused",
			"TransactionFailed",
			"UninstallRefused",
			"UninstallRefused in use",
			"StatementFailed session held",
			"DriftUnchecked damaged ledger",
			"RecordFailed no ledger",
			"ConnectRefused drift",
			"ConnectRefused roles",
			"DriftUnchecked drift",
			"DraftInputUnread",
			"FileTooLarge"
		] satisfies ReadonlyArray<Reached<Shared>>,
		check: (_, c: Case<Shared>) => (refusal) =>
			Effect.sync(() => {
				const { found, names } = refusal
				c.note(found)
				const fix = fixText(refusal)
				assert.ok(Str.includes(names)(fix), `${found}'s fix names no ${names}: ${fix}`)
				if (refusal.kind === "stop") {
					assert.equal(refusal.stop.outcome, refusal.outcome, `${found}'s outcome`)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the words of the fix of what each reason found, and what the database holds when it stops"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/errors.ts",
				original: '\tProofsUnrecorded: "proofs",',
				replacement: '\tProofsUnrecorded: "record",',
				why: "A drift check that found no drift but could not record its proofs is reported as a failed file that rolled back, a rerun resuming at it, where every folder applied and the catalog is the snapshot's."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/errors.ts",
				original: '\t\tcase "CommitLost":\n\t\t\treturn "connection"',
				replacement: '\t\tcase "CommitLost":\n\t\t\treturn refused',
				why: "A read whose connection was lost is told the fix of a read the server refused, or a file's of a failing statement, where the server never answered."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/errors.ts",
				original: '\t\t\treturn failureFix(reason.failure, "read")',
				replacement: '\t\t\treturn failureFix(reason.failure, "ledger")',
				why: "A ledger or owner the server refused to read is told the ledger was changed by hand and to restore it from a backup."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/errors.ts",
				original:
					'\t\tcase "FileCommitRefused":\n\t\t\treturn failureFix(reason.failure, "statement")',
				replacement:
					'\t\t\treturn failureFix(reason.failure, "statement")\n\t\tcase "FileCommitRefused":\n\t\t\treturn "commit"',
				why: "A COMMIT its deferred laws refused, which rolled the file back, is told the ledger tells whether it committed."
			},
			{
				file: "packages/grizzle/src/cli/report.ts",
				original: '\tconnect: "nothingChecked",',
				replacement: '\tconnect: "drifted",',
				why: "A grizzle drift whose connection was refused is reported as a catalog that differs from the snapshot, where no drift check ran."
			},
			{
				file: "packages/grizzle/src/cli/errors.ts",
				original: '\t\tcase "DraftInputUnread":\n\t\t\treturn cliFix.draftInput',
				replacement: '\t\tcase "DraftInputUnread":\n\t\t\treturn cliFix.filesystem',
				why: "An unreadable draft input, the lockfile or grizzle's own files, is told to fix the migrations directory."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/errors.ts",
				original: '\t\tcase sqlstates.objectInUse:\n\t\t\treturn "inUse"',
				replacement: '\t\tcase sqlstates.objectInUse:\n\t\t\treturn "uninstall"',
				why: "An uninstall refused for a slot a leader streams from is told to revoke a grant the DETAIL names, as before neon-r3 pub-cli-refusals#3, where no grant stands in the way."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/errors.ts",
				original:
					'\t\tcase "LedgerDamaged":\n\t\t\treturn "ledger"\n\t\tcase "LedgerUnread":\n\t\tcase "ReplayRefused":',
				replacement:
					'\t\tcase "LedgerDamaged":\n\t\t\treturn "unchecked"\n\t\tcase "LedgerUnread":\n\t\tcase "ReplayRefused":',
				why: "A drift check stopped by a damaged ledger is told to run it again, as before neon-r3 pub-cli-refusals#3, which fails the same way."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/errors.ts",
				original: "\t\t\treturn failureFix(reason.failure, diagnosisFix[reason.diagnosis])",
				replacement: '\t\t\treturn failureFix(reason.failure, "statement")',
				why: "A statement refused for another session's temporary object is told to fix the failing file, as before neon-r3 pub-cli-refusals#3, where the file is not at fault."
			}
		]
	}
)
