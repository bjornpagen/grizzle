import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Order, Record as Rec } from "effect"
import type { MigrateReason } from "#adapter/migrate/errors.ts"
import { jsonText } from "#compiler/core/trusted.ts"
import {
	batchOwned,
	caseOwned,
	type Entry,
	type Part,
	type Program
} from "#test/support/types/batch/batch.ts"

/**
 * The command-refusal program: a connecting command's refusal holds only a reason its command can raise (cli/report.ts
 * CommandStop), so no report pairs a command with an outcome it cannot leave, a refused `grizzle roles` with "nothing was
 * dropped" among them.
 *
 * Each cell is a command and a reason: the command's stop over a MigrateError of that reason alone, which compiles
 * exactly where the command raises the reason. The oracle is raisedBy, the commands that raise each reason as their
 * code does: migrate every reason of the apply runner (adapter/migrate/apply.ts applyMigrations), drift its target's,
 * its connection's and its drift check's (checkDriftOf), vacuum-analyze its connection's and its tables' read, VACUUM
 * and restatement (adapter/migrate/statistics.ts vacuumAnalyzeTargets), reindex its connection's, its tables' read and
 * REINDEX (adapter/migrate/reindex.ts reindexTargets), roles its connection's and its read of the cluster's roles
 * (adapter/migrate/uninstall.ts installationRoles), uninstall those and its apply locks' and its transaction's
 * (uninstallTargets), and none a deployment's database's alone (adapter/migrate/database.ts).
 */
const commands = [
	"migrate",
	"drift",
	"vacuum-analyze",
	"reindex",
	"roles",
	"uninstall",
	"retire"
] as const

type Command = (typeof commands)[number]

/** The stop of each command (cli/report.ts). */
const stopOf: { readonly [C in Command]: string } = {
	migrate: "MigrateStopped",
	drift: "DriftStopped",
	"vacuum-analyze": "VacuumAnalyzeStopped",
	reindex: "ReindexStopped",
	roles: "RolesStopped",
	uninstall: "UninstallStopped",
	retire: "RetireStopped"
}

const every: ReadonlyArray<Command> = commands
const applies: ReadonlyArray<Command> = ["migrate"]
const targets: ReadonlyArray<Command> = ["migrate", "drift", "retire"]
const locks: ReadonlyArray<Command> = ["migrate", "uninstall", "retire"]
const flights: ReadonlyArray<Command> = ["migrate", "retire"]
const listings: ReadonlyArray<Command> = ["roles", "uninstall"]
const none: ReadonlyArray<Command> = []

/** The commands that raise each reason. */
const raisedBy: { readonly [T in MigrateReason["_tag"]]: ReadonlyArray<Command> } = {
	ConnectRefused: every,
	InputRefused: targets,
	LedgerUncompiled: ["migrate", "drift"],
	SignInUnplanned: ["migrate", "drift"],
	Drifted: ["migrate", "drift"],
	DriftUnchecked: ["migrate", "drift"],
	LocksUnread: locks,
	LockUnread: locks,
	ApplyBusy: locks,
	NamespaceUnread: listings,
	UninstallRefused: ["uninstall"],
	SurveyFailed: applies,
	StackTooShallow: applies,
	BlockSizeMismatched: applies,
	AdviceUnloaded: applies,
	MigratorPreloads: applies,
	LockTableShort: applies,
	RoleUnread: applies,
	OwnerUnread: applies,
	OwnedByAnother: applies,
	WalLevelMinimal: applies,
	SignInRefused: applies,
	SignInUnalterable: applies,
	SignInTracked: applies,
	SignInUnread: applies,
	SignInUnconnected: applies,
	SignInFailed: applies,
	DecoderUnreplicated: applies,
	LedgerUnread: applies,
	LedgerDamaged: applies,
	AppliedEdited: applies,
	FolderRefused: applies,
	SnapshotUnreached: applies,
	StatementFailed: applies,
	GuardedTableUnbracketed: applies,
	TransactionFailed: applies,
	BracketFailed: applies,
	LedgerUnlocked: applies,
	AdviceRefused: applies,
	RecordFailed: applies,
	FileCommitRefused: applies,
	FileCommitLost: applies,
	ProofsUnrecorded: applies,
	SizesUnstated: applies,
	VacuumAnalyzeFailed: ["vacuum-analyze"],
	ReindexFailed: ["reindex"],
	OrphansUnadopted: applies,
	DatabaseUnread: none,
	DatabaseUnfit: none,
	DatabaseRefused: none,
	OrphansRefused: none,
	GenerationsUnread: flights,
	GenerationBlocked: applies,
	FlightsFailed: flights,
	FlightsDrifted: flights,
	RetireRefused: ["retire"]
}

/** Every reason, in code point order. */
const reasons: ReadonlyArray<MigrateReason["_tag"]> = Arr.sort(Rec.keys(raisedBy), Order.String)

/** One cell: a command, and a reason its stop is given. */
interface RefusalCell {
	readonly command: Command
	readonly reason: MigrateReason["_tag"]
}

const cells: ReadonlyArray<RefusalCell> = Arr.flatMap(commands, (command) =>
	Arr.map(reasons, (reason) => ({ command, reason }))
)

/** The cells of commandRefusalsBox, minted as a dictionary in its door (command-refusals.dictionary.ts). */
export const commandRefusalsBoxItems: Arr.NonEmptyReadonlyArray<RefusalCell> = [
	defined(cells[0], "a cell of the command-refusals box"),
	...Arr.drop(cells, 1)
]

/** Whether the cell's command raises its reason. */
export const raises = (c: RefusalCell): boolean => Arr.contains(raisedBy[c.reason], c.command)

/** A cell's lines: a MigrateError of its reason alone, by its tag, then its command's stop over it, refused where none is raised. */
const cellLines = (c: RefusalCell, i: number): ReadonlyArray<string> => [
	`declare const e${i}: MigrateError<Extract<MigrateReason, { readonly _tag: ${jsonText(c.reason)} }>>`,
	...(raises(c)
		? []
		: [`// @ts-expect-error -- refused: grizzle ${c.command} raises no ${c.reason}`]),
	`export const p${i} = new ${stopOf[c.command]}({ error: e${i} })`
]

/** A program's imports, the batch's own, each exported again, so a batch whose cells read none still reads them. */
const headerOf = (entry: Entry): Part => {
	const stops = Arr.join(
		Arr.map(commands, (c) => stopOf[c]),
		", "
	)
	return {
		owner: batchOwned,
		lines: [
			"// Generated by test/types/api/command-refusals.ts: each command's stop over each reason.",
			`import { ${stops} } from ${jsonText(entry("packages/grizzle/src/cli/report.ts"))}`,
			`import type { MigrateError, MigrateReason } from ${jsonText(entry("packages/grizzle/src/adapter/migrate/errors.ts"))}`,
			`export { ${stops} }`,
			"export type { MigrateError, MigrateReason }"
		]
	}
}

/** The program over a batch's cells. */
export const commandRefusalsProgram = (
	cells: Arr.NonEmptyReadonlyArray<RefusalCell>,
	entry: Entry
): Program => [
	{
		file: "index.ts",
		parts: [
			headerOf(entry),
			...Arr.map(cells, (c, i) => ({ owner: caseOwned(i), lines: cellLines(c, i) }))
		]
	}
]
