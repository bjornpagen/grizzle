import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { Array as Arr, Formatter, Order, String as Str } from "effect"
import type { FolderTexts } from "#adapter/migrate/input.ts"
import { type LoginFileKind, loginFileKinds, loginFiles } from "#cli/files.ts"
import type { refusalText } from "#cli/refusals.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import { handleRenames } from "#compiler/deploy/diff/declared.ts"
import type { AbandonedSchema, Declarations, MigrationPlan } from "#compiler/deploy/diff/plan.ts"
import {
	compareOrdinals,
	type FolderOrdinal,
	ordinalAfter
} from "#compiler/deploy/ledger/ordinal.ts"
import {
	type MigrationName,
	parseFolderName,
	parseMigrationName
} from "#compiler/deploy/render/folder.ts"
import {
	type ChangedDraft,
	customMigration,
	type UnchangedDraft,
	type GenerateResult,
	generateMigration
} from "#compiler/deploy/render/generate.ts"
import { rosterFates, targetState } from "#compiler/deploy/snapshot/build.ts"
import { emptySnapshot, installedState } from "#compiler/deploy/snapshot/read.ts"
import type { DeploySnapshot, PriorSnapshot } from "#compiler/deploy/snapshot/types.ts"
import { lawChecks } from "#compiler/deploy/snapshot/violation.ts"
import {
	type Codebook,
	draftCodebook,
	firstCodebook,
	noPreviousRosters,
	type PreviousRoster,
	reorderRefusal,
	noHistory
} from "#compiler/ir/codes.ts"
import type { SchemaDesc } from "#compiler/ir/desc.ts"
import type { Roster } from "#compiler/ir/scalar.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import type { InstallExtension } from "#compiler/physical/install/extension.ts"
import { manifestFileName, snapshotFileName, historyOf } from "#compiler/plan/serve.ts"
import type { AnySchema } from "#compiler/public/schema.ts"
import { installationsOf, type OwnedLogin } from "#compiler/schema/own.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import { succeeded } from "#test/support/assert.ts"
import { chunked } from "#test/support/chunked.ts"
import {
	allocatedLevels,
	type TestCodes,
	firstCodes,
	fixtureInstallation,
	installedCodes
} from "#test/support/compile.ts"
import type { SchemaDesc as AuthoredSchemaDesc } from "#test/support/fixtures/ir/desc.ts"
import { atDeclaredName, type InstalledAt } from "#test/support/kernel/naming.ts"
import { ownedInput, owning } from "#test/support/policy.ts"

/** What a deployment test compiles: a schema value, a decoded SchemaDesc, or a description authored as a fixture. */
export type DeploySubject = AnySchema | SchemaDesc | AuthoredSchemaDesc

/** What an installation is compiled under: its schema, the installer extensions besides the residual
 * laws' and the derived relations' (a workload's index requests), and its codes, a fresh installation's or those a
 * draft drafted from the snapshot it continues (draftCodes). */
export interface CompileOver {
	readonly schema: InstalledAt
	/** The logins the installation serves, each its roles and the guards their certificates state (InstallOptions
	 * `logins`): a served workload's extension (compiled-served.ts servedOver) certifies the roles of its own. */
	readonly logins: ReadonlyArray<OwnedLogin>
	readonly extensions: ReadonlyArray<InstallExtension>
	readonly codes: TestCodes
}
/** As `grizzle generate` drafts a first installation: its declared schema, no login, no workload, a fresh one's codes. */
export const asDrafted: CompileOver = {
	schema: atDeclaredName,
	logins: [],
	extensions: [],
	codes: firstCodes
}

/** The complete installation of a schema, or the refusal of it: natives, residual laws and derived relations
 * (completeInstallOptions, the options generate composes), under `over`, storing every derived relation that can be
 * stored (compile.ts fixtureInstallation), whatever its logins' programs read. */
export const compilation = (
	desc: DeploySubject,
	over: CompileOver
): Result.Result<Installation, CompileError> => {
	const owned = owning(desc)
	const installation =
		over.schema.kind === "declared"
			? installationsOf(owned)
			: allocatedLevels(over.schema.installation, owned.levels)
	const codes = over.codes.kind === "installed" ? over.codes.codes : firstCodebook(rostersOf(owned))
	return fixtureInstallation(
		owned,
		completeInstallOptions(owned, installation, over.logins, over.extensions, codes, "pinned")
	)
}

/** The complete installation of a schema (`compilation`), which compiles. */
export const compile = (desc: DeploySubject, over: CompileOver): Installation =>
	succeeded(compilation(desc, over))

/** The rosters the snapshot `previous` records, each with what a draft under `declared` makes of it against `rosters`
 * (deploy/snapshot/build.ts rosterFates): none for an empty migrations directory. */
const previousRosters = (
	previous: Previous,
	declared: Declarations,
	rosters: ReadonlyArray<Roster>
): ReadonlyArray<PreviousRoster> =>
	previous.kind === "snapshot"
		? rosterFates(
				previous.snapshot,
				declared,
				Arr.map(rosters, (r) => r.closed)
			)
		: noPreviousRosters

/** No rename and no drop declared, as the command line states it: a draft that only adds, or whose drops a test means to
 * see refused. */
export { noDeclarations } from "#compiler/plan/migration.ts"

/**
 * The codes `grizzle generate` drafts for `desc` from `previous` (cli/generate.ts draftInput): each roster's codes
 * continued from those of the roster it continues (previousRosters) under the handle renames `declared` declares
 * (checked as the CLI checks them, deploy/diff/declared.ts handleRenames, its refusal the draft's), and the spellings
 * `previous` records (historyOf), or D1's
 * refusal of a roster declared out of its codes' order, or the schema's own refusal where it does not own, as the CLI
 * meets it before it drafts (cli/generate.ts draftInput reads an owned schema).
 */
export const draftCodes = (
	desc: DeploySubject,
	previous: Previous,
	declared: Declarations
): Result.Result<Codebook, CompileError> =>
	Result.flatMap(ownedInput(desc), (owned) => {
		const rosters = rostersOf(owned)
		const fates = previousRosters(previous, declared, rosters)
		const installed = installedState(
			previous.kind === "snapshot"
				? previous.snapshot
				: emptySnapshot({ schemaName: owned.name, schema: owned.name })
		)
		return Result.flatMap(
			handleRenames(installed, fates, declared, rosters, owned.name),
			(renames) =>
				Result.mapError(
					draftCodebook(
						fates,
						renames,
						rosters,
						previous.kind === "snapshot" ? historyOf(previous.snapshot) : noHistory
					),
					reorderRefusal
				)
		)
	})

/**
 * The ordinal of a history's folder at `place`, from 0: the chain's first ordinal stepped `place` times by the CLI's
 * own successor (ledger/ordinal.ts ordinalAfter), so a history's folders take their drafting order, each one past the one
 * before, as the CLI names a chain's folders. It is every harness's one stand-in for the CLI's ordinals: an installed
 * history drafts its folder of step k, from 0, at place k (test/support/install-migrate.ts draftVersion), so a fixture
 * that drafts past an installed history's folders, at a place past theirs, sorts after them by construction.
 */
export const draftedAt = (place: number): FolderOrdinal => {
	let ordinal = ordinalAfter([])
	for (let step = 0; step < place; step++) {
		ordinal = ordinalAfter([ordinal])
	}
	return ordinal
}

/**
 * A custom migration (`grizzle generate --custom`, deploy/render/generate.ts customMigration) over `snapshot`, drafted at
 * the history's `ordinal` on the tests' one clock (draftedAt), holding one data step written by hand, `statements` as its
 * one transactional file: what a person writes when a migration's VALIDATE refuses the rows that hold a removed code.
 */
export const customDataStep = (
	snapshot: DeploySnapshot,
	ordinal: number,
	statements: NonEmptyReadonlyArray<string>
): FolderTexts => {
	const folder = succeeded(
		customMigration({
			snapshot,
			name: parsedMigrationName(`data_${ordinal}`),
			ordinal: draftedAt(ordinal)
		}),
		"a custom migration"
	)
	return {
		name: folder.name,
		metaText: folder.metaText,
		files: [{ name: "01-data.sql", text: chunked(Arr.join(statements, "\n")) }]
	}
}

/**
 * The committed snapshot a draft continues: the installation's empty snapshot, as a migrations directory without the
 * schema's folder reads, with the schemas that directory holds and the configuration no longer lists, which the CLI
 * names for a schema's first draft (cli/generate.ts abandonedSchemas); or a snapshot drafted before, whose draft
 * abandons none.
 */
export type Previous =
	| { readonly kind: "empty"; readonly abandoned: ReadonlyArray<AbandonedSchema> }
	| { readonly kind: "snapshot"; readonly snapshot: DeploySnapshot }
/** The empty snapshot of a migrations directory that holds no other schema. */
export const fromEmpty: Previous = { kind: "empty", abandoned: [] }
/** The empty snapshot of a migrations directory that still holds `abandoned`, schemas the configuration no longer
 * lists: the draft starts the schema under the loss of their rows, a decision only the reviewer makes. */
export const fromEmptyBeside = (abandoned: NonEmptyReadonlyArray<AbandonedSchema>): Previous => ({
	kind: "empty",
	abandoned
})
/** What a draft continues from a snapshot a test holds (PriorSnapshot): the committed one, or the empty one's start. */
export const fromSnapshot = (snapshot: PriorSnapshot): Previous =>
	snapshot.kind === "empty" ? fromEmpty : { kind: "snapshot", snapshot }

/** The entries of a schema's migrations directory that are no migration folder: the snapshot's two files and the
 * directory of each kind of file generate writes per login (cli/files.ts loginFiles), by the names the CLI writes them
 * under. */
export const besideFolders: ReadonlySet<string> = new Set([
	snapshotFileName,
	manifestFileName,
	...Arr.map(loginFileKinds, (kind) => loginFiles[kind].directory)
])

/** The migration folders among a schema directory's `entries`, in their ordinals' order, which is drafting order
 * (ledger/ordinal.ts compareOrdinals), a name of no folder after them in name order: every entry but the snapshot's files, the
 * login files' directories (`besideFolders`) and a hidden one, which no generator writes. */
export const migrationFolders = (entries: ReadonlyArray<string>): Array<string> =>
	Arr.sort(
		Arr.filter(entries, (n) => !besideFolders.has(n) && !Str.startsWith(".")(n)),
		Order.make((a: string, b: string) => {
			const ordinalA = parseFolderName(a)?.ordinal
			const ordinalB = parseFolderName(b)?.ordinal
			if (ordinalA === undefined || ordinalB === undefined) {
				return ordinalA === ordinalB ? Order.String(a, b) : ordinalA === undefined ? 1 : -1
			}
			const order = compareOrdinals(ordinalA, ordinalB)
			return order === 0 ? Order.String(a, b) : order < 0 ? -1 : 1
		})
	)

/**
 * How a login's committed files beside the snapshot (cli/files.ts loginFiles) stand to the ones generate writes now:
 * `missing`, none committed; `stale`, committed before a change the OpenAPI document states too. The document is read
 * off the served file (packages/openapi/src/openapi.ts) and states the snapshot's fingerprint, as its `version`, and
 * what every program does with the relations it names, so such a change leaves both files stale.
 */
type LoginFilesState = "missing" | "stale"

/**
 * The finding `grizzle check` names a login's file of each kind by, in each LoginFilesState, none for a file the state
 * leaves as it is: each of the three files of a login's served module, the module, its loader and the loader's
 * declaration, whose texts are its login's name and its configuration's path alone, is never stale.
 */
const loginFileFinding = {
	served: { missing: "servedMissing", stale: "servedStale" },
	module: { missing: "moduleMissing", stale: undefined },
	loader: { missing: "moduleMissing", stale: undefined },
	declaration: { missing: "moduleMissing", stale: undefined },
	openapi: { missing: "documentMissing", stale: "documentStale" }
} as const satisfies {
	readonly [K in LoginFileKind]: {
		readonly [S in LoginFilesState]: keyof typeof refusalText | undefined
	}
}

/** One of check's findings on a login's files: its kind, and the kind of file it names. */
interface LoginFileFinding {
	readonly kind: keyof typeof refusalText
	readonly file: LoginFileKind
}

/**
 * What `grizzle check` finds of one login's files in `state` (LoginFilesState): each kind of file generate writes per
 * login found so, in the order check reads them, the served file's finding, then its module's, its loader's and its
 * declaration's, then its document's.
 */
export const loginFileFindings = (state: LoginFilesState): ReadonlyArray<LoginFileFinding> =>
	Arr.flatMap(loginFileKinds, (file) => {
		const kind = loginFileFinding[file][state]
		return kind === undefined ? [] : [{ kind, file }]
	})

/** A folder ordinal a test gives, read as a folder's name's is (folder.ts parseFolderName): one of no canonical numeral is
 * a defect of the test. */
export const parsedOrdinal = (text: string): FolderOrdinal => {
	const parsed = parseFolderName(`${text}_ordinal`)
	if (parsed === undefined) {
		throw new Error(`the test names an ordinal ${Formatter.format(text)}, of no canonical numeral`)
	}
	return parsed.ordinal
}

/** A migration name a test gives, parsed as `--name` is (folder.ts parseMigrationName): one it refuses is a defect of
 * the test. */
export const parsedMigrationName = (name: string): MigrationName => {
	const parsed = parseMigrationName(name)
	if (parsed === undefined) {
		throw new Error(
			`the test names a migration ${Formatter.format(name)}, of no folder name's shape`
		)
	}
	return parsed
}

/** A draft as `grizzle generate` makes it, every input stated: the snapshot it continues, the renames and drops it declares (noDeclarations for none, `--rename` and `--drop`) and its folder name, its
 * ordinal (draftedAt) and its name parsed as `--name` is (parsedMigrationName). */
interface DraftInput {
	readonly installation: Installation
	readonly ordinal: FolderOrdinal
	readonly previous: Previous
	readonly declared: Declarations
	readonly name: string
}

/** `g` as the change a test drafted: a draft that changes nothing, which has no folder, is the test's own fault. */
export const asChange = <F>(g: UnchangedDraft | ChangedDraft<F>): ChangedDraft<F> => {
	if (g.change === "none") {
		throw new Error("a draft that changes the schema; this one changes nothing")
	}
	return g
}

/** The steps of a draft's plan: an unchanged draft has no plan, so it runs no step. */
export const stepsOf = (g: UnchangedDraft | ChangedDraft<unknown>): MigrationPlan["steps"] =>
	g.change === "none" ? [] : g.plan.steps

/** The draft of `input` as generate makes it: a change (ChangedDraft), or one that changes nothing, which has no folder. */
export const generate = (input: DraftInput): Result.Result<GenerateResult, CompileError> =>
	generateMigration(
		{
			previous:
				input.previous.kind === "snapshot"
					? input.previous.snapshot
					: emptySnapshot({
							schemaName: input.installation.owned.name,
							schema: input.installation.names.schema
						}),
			installation: input.installation,
			declared: input.declared,
			naming: { kind: "named", name: parsedMigrationName(input.name) },
			ordinal: input.ordinal,
			abandoned: input.previous.kind === "empty" ? input.previous.abandoned : []
		},
		silentPhases
	)

/**
 * Every statement a fresh installation of `installation` runs, as a draft from the empty snapshot creates it: each
 * object of the snapshot's content whole, the migrations ledger's among them, in install order (build.ts targetState).
 * A committed snapshot records a function and a constant by its header (snapshot/recorded.ts), so a model of the
 * catalog that evaluates a constant installs from these.
 */
export const installedStatements = (installation: Installation): ReadonlyArray<SqlStatement> =>
	Arr.flatMap(
		succeeded(
			targetState({ installation, checks: lawChecks(installation) }),
			"the installation's content"
		).manifest.objects,
		(o) => o.ddl
	)

/** One step of a chain: the schema drafted, what it is compiled under, and the renames and drops it declares. */
interface Step {
	readonly desc: DeploySubject
	readonly options: CompileOver
	readonly declared: Declarations
}

/** Drafts a chain of migrations, each from the previous step's snapshot, the first from `previous`, its codes drafted
 * from that snapshot's (draftCodes) whatever codes the step's options state; step i is named `step_<i + 1>`, with no
 * workload. */
export const draftChain = (
	steps: ReadonlyArray<Step>,
	previous: Previous
): ReadonlyArray<GenerateResult> => {
	const out: Array<GenerateResult> = []
	let from = previous
	for (const [i, s] of steps.entries()) {
		const codes = succeeded(draftCodes(s.desc, from, s.declared))
		const g = succeeded(
			generate({
				installation: compile(s.desc, { ...s.options, codes: installedCodes(codes) }),
				ordinal: draftedAt(i + 1),
				previous: from,
				declared: s.declared,
				name: `step_${i + 1}`
			})
		)
		out.push(g)
		from = fromSnapshot(g.snapshot)
	}
	return out
}
