import { ChunkView, chunksOf, readJson, type TextChunks } from "@bjornpagen/grizzle-text/chunks"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Option,
	Path,
	type PlatformError,
	Record as Rec,
	Result,
	type Scope
} from "effect"
import { matchesFile } from "#adapter/boundary/files.ts"
import { fromEngine } from "#adapter/engine.ts"
import {
	atPlace,
	type PlannedServed,
	type ServedEntry,
	servedEntry,
	servedFlights,
	type ServedRefusal
} from "#adapter/served/compile.ts"
import { artifactsOver, basisUnder, loginPrograms } from "#adapter/served/login.ts"
import type { DraftRequest, GenerateMode } from "#cli/args.ts"
import {
	continuedChain,
	type DraftedCommitted,
	draftedCommitted,
	namedAmong
} from "#cli/committed.ts"
import {
	type CliError,
	CustomBeforeInstall,
	DraftRefused,
	fileFailure,
	MigrationsUnread,
	cliError,
	RosterReordered,
	type RepeatedFlag,
	SchemaChoiceRefused,
	type SchemaNames,
	ServedRefused,
	TreeUnread
} from "#cli/errors.ts"
import {
	commitFlightFiles,
	commitFolder,
	commitLoginFiles,
	type FlightPaths,
	flightFileKinds,
	commitSnapshotFiles,
	listMigrations,
	type Placed,
	type LoginFileKind,
	loginFileKinds,
	loginFiles,
	type LoginPaths,
	type MigrationsListing,
	readSchemaTree,
	schemaDirectory,
	type Staging,
	stageFlightFiles,
	stageFolder,
	stageLoginFile,
	stageSnapshotFiles,
	stagingArea,
	unsplitWithin
} from "#cli/files.ts"
import { type GeneratedFlights, schemaFlights } from "#cli/flights.ts"
import {
	type CompiledSchema,
	type ConfiguredSchema,
	compileSchema,
	type LoadedConfig
} from "#cli/installations.ts"
import { phasedEffect } from "#cli/phases.ts"
import { type FlightGeneration, RoleViews, type ServableRole } from "#compiler/plan/change.ts"
import {
	type Codebook,
	type CompileError,
	defect,
	draftCodebook,
	Engine,
	isCompileError,
	type PreviousRoster,
	type RosterRenames,
	type InstalledSource,
	namedLogin,
	type Phases,
	phased,
	plannedArtifacts,
	unserved,
	rostersOf,
	sameLevel,
	type SqlStatement,
	transactionClock,
	unrepresentableKeys,
	type RealityArtifacts,
	type QueryDesc,
	type SchemaArtifacts,
	type SchemaContent,
	servedTogether,
	jsonText,
	wellFormed
} from "#compiler/plan/common.ts"
import { installedState, ordinalAfter } from "#compiler/plan/migrate.ts"
import {
	type AbandonedSchema,
	planWorkload,
	completeInstallOptions,
	customMigration,
	type Declarations,
	derivedFacts,
	type DraftInput,
	draftOf,
	findMarkers,
	type FolderNaming,
	generatedFileMaxBytes,
	type Installation,
	handleRenames,
	installationOver,
	lossText,
	type MigrationDraft,
	type MigrationFolder,
	planMigration,
	type FolderOrdinal,
	type PlannedDraft,
	type ProgramFootprints,
	renderMigration,
	servedWorkload,
	servedWorkloadExtension,
	type History,
	writeRuntimeSnapshot,
	writeSnapshot
} from "#compiler/plan/migration.ts"
import { RoleReaders, type RoleReads } from "#compiler/plan/read.ts"
import {
	type DecodedSnapshot,
	decodedSnapshot,
	type DeploySnapshot,
	derivedHolds,
	installationsOf,
	installBasis,
	type PriorSnapshot,
	recordHolds,
	rosterFates,
	type SnapshotFile,
	snapshotFileName,
	type SnapshotFiles,
	historyOf,
	type InstallBasis,
	type PlanBasis,
	readingWithin,
	servedImportsOf,
	servedReachOf
} from "#compiler/plan/serve.ts"

/**
 * A generate the command line asks for, read against the configuration as the command starts (chosenSchemas): what
 * it makes, a draft with its declared renames, drops and writes, the configured schemas it drafts, in configured
 * order, and where its phases are reported.
 */
interface GenerateOptions {
	readonly mode: GenerateMode
	/** The configured schemas the draft applies to: the one `--schema` names, or every one (chosenSchemas). */
	readonly schemas: Arr.NonEmptyReadonlyArray<ConfiguredSchema>
	/** What the run's phases are reported to (`--phases`), or silentPhases. */
	readonly phases: Phases
}

export interface DraftMarker {
	readonly file: string
	readonly kind: ReturnType<typeof findMarkers>[number]["kind"]
	readonly line: number
}

/** A loss of stored data a drafted folder leaves to the reviewer: its file, and what it loses (render/folder.ts lossText). */
interface DraftLoss {
	readonly file: string
	readonly loses: string
}

/**
 * What generate wrote for one schema's snapshot: nothing; the snapshot files written again for their derived facts
 * alone, with no folder; an empty custom folder, as it was staged (StagedFolder) and its path; or a drafted folder, as
 * it was staged and its path, and the snapshot files it replaced, manifest.json's path and snapshot.json's.
 */
type Written =
	| { readonly kind: "unchanged" }
	| { readonly kind: "rederived"; readonly snapshotPaths: ReadonlyArray<string> }
	| { readonly kind: "custom"; readonly folder: StagedFolder; readonly path: string }
	| {
			readonly kind: "drafted"
			readonly folder: StagedFolder
			readonly path: string
			readonly snapshotPaths: ReadonlyArray<string>
	  }

/**
 * `grizzle generate` and `grizzle generate --custom`.
 *
 * For each configured schema (or the one `--schema` names), the command reads the committed snapshot and folders
 * (committed.ts), compiles the schema with every installer extension a deployment needs, its derived relations, its logins' workloads' access paths and statistics and its logins' worlds, and hands the
 * installation, the previous snapshot, each workload program's access and the access requests, the name and the
 * ordinal to the pure generator (compiler/deploy/render/generate.ts). The generator diffs the snapshots and renders
 * the phased files and meta.json; this command supplies the ordinal, the committed chain's next (folder.ts
 * ordinalAfter), and writes the result (files.ts):
 *
 * - a schema whose target equals its previous snapshot drafts nothing and keeps its snapshot's files, unless the derived
 *   runtime facts snapshot.json records are not the ones the compile derives, or it records none (build.ts
 *   derivedHolds), or manifest.json's record is not the compile's (build.ts recordHolds): then both files are written
 *   again from the compile's snapshot, with no folder, since neither the facts nor the record's layout of the content
 *   is part of the fingerprinted content;
 * - otherwise the folder `<migrations>/<schema>/<ordinal>_<name>/` is written whole, then manifest.json and
 *   snapshot.json are replaced by the new snapshot's. A folder may hold no SQL file when only the snapshot changed, such as a workload program whose
 *   access moved onto an index that already exists. Its name is `--name`, else derived from the change (compiler/deploy/render/naming.ts).
 *
 * A custom migration is the empty folder whose source and target are both the committed snapshot, for hand-written
 * data steps, named `--name`; the snapshot's files do not change.
 *
 * Beside the snapshot, every other draft brings the schema's served and openapi directories to the snapshot it commits:
 * each login of the configuration over the schema has its workload compiled under that snapshot (eachServedFile), and its
 * `served/<login>.json`, its served module `served/<login>.ts` and its OpenAPI document `openapi/<login>.json`, read off
 * that served file, are written where
 * the directory does not hold that text, and the files of a login the configuration no longer lists are removed. A
 * custom folder changes no snapshot and compiles nothing, so it leaves them.
 *
 * Every selected schema drafts before anything is put in place, each file staged as its text is made and held no longer
 * (files.ts Staging), so a schema the compiler refuses leaves no file of any schema in place, and the heap holds a
 * schema's compile and one file's text at a time, never every file's; a name the previous snapshot holds that the schema
 * no longer does is refused unless the command line
 * declares it renamed or dropped (`--rename`, `--drop`). The report lists each written file, each marker a reviewer
 * must resolve (a placeholder to fill, a group of statements to confirm), and each loss of stored data a reviewer must
 * decide, before `grizzle check` and `grizzle migrate` accept the folder. A schema's first draft beside the migrations of schemas the configuration no longer lists, which a schema
 * renamed in code leaves, starts the schema under the loss of their rows (abandonedSchemas). generate never reads the
 * configuration's connection.
 */
export type SchemaGenerateReport = Written & {
	readonly schema: string
	readonly ident: string
	/** The snapshot the schema's directory now commits. */
	readonly fingerprint: string
	/** The path of each served file and OpenAPI document written, its text not the one the directory held. */
	readonly served: ReadonlyArray<string>
	/** The path of each served file and OpenAPI document removed, of a login the configuration no longer lists. */
	readonly unserved: ReadonlyArray<string>
	/**
	 * The path of each flight file written, the three where the schema's flights changed, which `grizzle migrate` must
	 * install before an application calls them, a folder drafted or not; none where they did not.
	 */
	readonly flights: ReadonlyArray<string>
}

/** The refusal of `step` of a schema's draft, which the compiler refused. */
const draftRefused =
	(schema: string, step: DraftRefused["step"]) =>
	(error: CompileError): CliError =>
		cliError(new DraftRefused({ declared: schema, step, error }))

/**
 * The configured schemas a drafting command line's request applies to (args.ts DraftRequest), read once as generate or
 * draft-key starts (compile-commands.ts): the one `--schema` names (committed.ts namedAmong), or every one; refused
 * (SchemaChoiceRefused) where several are configured and a custom folder or a declaration, each one schema's, names
 * none.
 */
export const chosenSchemas = (
	config: LoadedConfig,
	request: DraftRequest
): Result.Result<Arr.NonEmptyReadonlyArray<ConfiguredSchema>, CliError> => {
	const choice = request.schema
	if (choice.kind === "named") {
		return namedAmong(config.schemas, schemaNames, choice.name, "configuration")
	}
	const unchosen = (
		by: Extract<SchemaChoiceRefused["fault"], { readonly kind: "unchosen" }>["by"]
	) =>
		new SchemaChoiceRefused({
			fault: { kind: "unchosen", by, schemas: Arr.map(config.schemas, schemaNames) }
		}).pipe(cliError, Result.fail)
	const mode = request.mode
	if (!Arr.isReadonlyArrayNonEmpty(Arr.tailNonEmpty(config.schemas))) {
		return Result.succeed(config.schemas)
	}
	switch (mode.kind) {
		case "custom":
			return unchosen({ kind: "custom" })
		case "draft":
			return Arr.match(declaringFlags(mode.declared), {
				onEmpty: () => Result.succeed(config.schemas),
				onNonEmpty: (flags) => unchosen({ kind: "declarations", flags })
			})
	}
}

/** A configured schema as a choice names it. */
const schemaNames = (s: ConfiguredSchema): SchemaNames => ({ declared: s.declared, ident: s.ident })

/** The flags that gave a request's declarations, in their order: `--rename`, `--drop` and `--writes`, each that did. */
const declaringFlags = (declared: Declarations): ReadonlyArray<RepeatedFlag> => [
	...(declared.renames.length > 0 ? (["rename"] as const) : []),
	...(declared.drops.length > 0 ? (["drop"] as const) : []),
	...(declared.writes.length > 0 ? (["writes"] as const) : [])
]

/**
 * What a draft does to a schema's directory of one kind of login file: the file of each login, by its declared name,
 * whose text the directory does not hold, staged (files.ts stageLoginFile), and the file of each login the
 * configuration no longer lists over the schema, removed.
 */
interface LoginWrites {
	readonly write: ReadonlyArray<string>
	readonly remove: ReadonlyArray<string>
}

/**
 * What a draft does to a schema's directories of login files, by kind (files.ts loginFiles), and to its flights: their
 * three files staged where the directory does not hold their texts (`staged`), else none.
 */
type ServedWrites = { readonly [K in LoginFileKind]: LoginWrites } & {
	readonly flights: "staged" | "held" | "removed"
}

/** A custom folder leaves the login files and the flights as they are. */
const noServedWrites: ServedWrites = {
	...Rec.map(loginFiles, () => ({ write: [], remove: [] })),
	flights: "held"
}

/**
 * A folder a draft staged (files.ts stageFolder): its name, its SQL files' names, each marker its files hold, and each
 * loss and each file's locks its meta.json records, which the report states once the folder is put in place; its texts
 * are written, and held no longer.
 */
interface StagedFolder {
	readonly name: string
	readonly files: ReadonlyArray<string>
	readonly markers: ReadonlyArray<DraftMarker>
	readonly losses: ReadonlyArray<DraftLoss>
	readonly locks: ReadonlyArray<{ readonly file: string; readonly locks: number }>
}

/**
 * A schema's draft, every file of it staged as its text was made (files.ts Staging): nothing to write; snapshot.json
 * and manifest.json staged again, its derived facts the compile's, with no folder, manifest.json by the entries it is
 * laid out in; an empty custom folder; or a drafted folder and its new snapshot's files. Beside any of them but the
 * custom folder, the login files of the snapshot the schema's directory commits once the draft is put in place
 * (commitDraft). It holds no text: a draft is held until every selected schema has drafted, and its texts are on disk.
 */
type StagedDraft = (
	| { readonly kind: "unchanged" }
	| { readonly kind: "rederived"; readonly manifest: ReadonlyArray<string> }
	| { readonly kind: "custom"; readonly folder: StagedFolder }
	| {
			readonly kind: "drafted"
			readonly folder: StagedFolder
			readonly manifest: ReadonlyArray<string>
	  }
) & {
	readonly schema: ConfiguredSchema
	readonly staging: Staging
	/** The fingerprint of the snapshot the schema's directory commits once the draft is put in place. */
	readonly fingerprint: string
	readonly served: ServedWrites
}

/**
 * What one login's served file compiles over: its base's artifacts, compiled under the draft's codes over every
 * relation; each of its roles with its ChangeSets compiled over them by the draft's workload plan
 * (program/workload/compile.ts servedWorkload), each write ranked under the installation's lock order, by the role's name in the
 * login; each role's reads as the same plan compiled them over them (loginReads), which asked the installation's
 * indexes and which the served file projects, compiling none again; and the footprint of every query program of its
 * workloads, by name, the plan's (WorkloadFootprints).
 */
interface PlannedLogin {
	readonly artifacts: RealityArtifacts<InstalledSource>
	readonly roles: ReadonlyMap<string, ServableRole<InstalledSource>>
	readonly reads: ReadonlyMap<string, RoleReads>
	readonly footprints: ProgramFootprints
}

/**
 * What every login of a schema's served file compiles over, by its declared name (PlannedLogin, draftInput); none for a
 * schema with no login, which compiles no served file.
 */
export type ServedBasis =
	| { readonly kind: "noLogin" }
	| ({ readonly kind: "logins" } & ServedLogins)

/** Each login's plan: planned before the installation. */
interface PlannedLogins {
	readonly logins: ReadonlyMap<string, PlannedLogin>
}

/**
 * Each login's plan (PlannedLogins) and the installation's statements, which the writer's grants of the schema's flights
 * are folded over (cli/flights.ts schemaFlights).
 */
interface ServedLogins extends PlannedLogins {
	readonly statements: ReadonlyArray<SqlStatement>
}

/** The closed imports of a login's programs (engine schema/reach.ts servedImportsOf), with the content of the level its
 * base is, which every login over the same level's artifacts admit. */
interface ServedLevel {
	readonly content: SchemaContent
	readonly served: ReadonlySet<QueryDesc>
}

/**
 * The logins' workloads and their roles' write filters, planned under the configured schema's artifacts and the names
 * the installation drafted gives it, so the index requests name its vector schema (program/workload/compile.ts
 * planWorkload), each login's programs over the law model its served file compiles over: the configured schema's for a
 * login over its level, and for a login over a level below, that level's, built once before the plan; then each
 * login's ChangeSets compiled once over the artifacts its served file compiles over (servedWorkload), each over the
 * front end the plan compiled of it where that is the one its compile builds, the variant of a ChangeSet over a role in
 * which every fill context holds a fact, over the plan's basis, with the transaction's clock
 * (program/workload/planned.ts PlannedFrontends), so its front end is compiled once, a login's over a level below as a
 * login's over the configured level: that level's artifacts are compiled over the basis the plan read, under the facts
 * the installation's plan records, as its snapshot records them (program/schema.ts plannedArtifacts,
 * deploy/snapshot/build.ts derivedFacts, adapter/served/login.ts basisUnder), so no level collects its own artifacts'
 * objects, under the draft's codes `codes`, each casting the programs' parameters to
 * the types the workload's plan declares (WorkloadPhysical.params), its programs' and those each login states beside
 * them (adapter/served/login.ts LoginInput `stated`), which the installation drafted installs and its snapshot records. The plan, with what each login's served file compiles over (ServedBasis): each role's change
 * members servable (program/workload/change.ts servableChanges), every write ranked under the installation's lock order, and
 * each role's reads compiled once (program/workload/compile.ts loginReads), whose plans asked the installation's
 * indexes and from which the served files are projected, and the plan without either, so no compiled write's front end,
 * analysis, schedule or placement, nor the plan's front ends, outlives this compile into the installation's
 * (installationUnder), where they were every compiled write's whole until the served files were projected. Every login's roles are named under its artifacts' installation before any login compiles
 * (physical/ddl/names.ts namedLogin), so a role whose PostgreSQL role does not fit is DraftRefused with
 * IdentifierTooLong; a program the checker refuses is DraftRefused, and a login's ChangeSet that does not compile
 * ServedRefused. The workload's plan and the change compile are phases reported to `phases` (`workload`, `changes`).
 */
const plannedLogins = Effect.fn("plannedLogins")(function* (
	schema: CompiledSchema,
	basis: InstallBasis,
	served: ReadonlyArray<ServedLevel>,
	codes: Codebook,
	phases: Phases
) {
	const { logins } = schema
	const refusedAt = (step: DraftRefused["step"]) => draftRefused(schema.declared, step)
	/**
	 * The configured schema's artifacts its logins are planned over, its programs' parameters unserved, and what their plan
	 * records of the domains and functions the installation installs before any workload is planned (program/schema.ts
	 * PlannedFacts): its own artifacts' text domains and library functions, and no served parameter type.
	 */
	const { artifacts: configuredArtifacts, facts: unservedFacts } = yield* Effect.mapError(
		fromEngine(plannedArtifacts(basis, unserved)),
		refusedAt("workload")
	)
	const options = { artifacts: configuredArtifacts }
	/**
	 * Each distinct level below the configured schema's a login stands on, its basis built once from the first such
	 * login's owned base, before the plan, and read by every login over the same level (sameLevel, the levels' content,
	 * never their objects), where each login built its own, its law model and law-violation DAG among them, though logins
	 * share levels (metis's measure-full at changes start: 21 logins' artifacts, 40 to 63 MB each, 807 MB, none shared),
	 * and where the plan planned every login over the configured schema's artifacts and the served compile built the
	 * level's law model after it, so no front end the plan kept of a login below was the one its served compile took
	 * (program/workload/planned.ts PlannedFrontends: 187 of metis's 208 missed) and every ChangeSet of one was compiled
	 * over both. The basis is under the installation's codes and its facts as the plan knows them before it plans
	 * (`unservedFacts`): the closed relations' constants, the foreign key graph's cycles and its references
	 * (deploy/snapshot/build.ts derivedFacts), which no workload moves, and the configured schema's own text domains and
	 * library functions; `planning`, the artifacts the level's logins are planned over (planWorkload), read under those
	 * facts as a Db over the level reads its snapshot's (ParamSource `recorded`), so no level collects its own artifacts'
	 * objects (physical/install/plan.ts artifactObjects). The plan reads of them the level's law model, checked schema,
	 * derived analysis, codes and level names, no installed name.
	 */
	const levels: Array<{
		readonly content: SchemaContent
		readonly basis: PlanBasis
		readonly planning: SchemaArtifacts
	}> = []
	const planningOf = (l: (typeof logins)[number]): Effect.Effect<SchemaArtifacts, CliError> => {
		if (sameLevel(l.login.base.content, schema.schema.content)) {
			return Effect.succeed(configuredArtifacts)
		}
		const known = Arr.findFirst(levels, (level) => sameLevel(level.content, l.login.base.content))
		if (Option.isSome(known)) {
			return Effect.succeed(known.value.planning)
		}
		/** The level read within the installation (engine physical/install/plan.ts readingWithin): the configured
		 * schema's checked schema, the one its plan's artifacts and its served artifacts read, its info, holding, canonical
		 * relation, definition and analysis of each relation, by reference, where each level analyzed its whole chain again
		 * (metis at PIN 2: nine levels, about 60 MB of analysis each, the shared base's), serving the level's logins'
		 * closed imports. */
		const within = readingWithin(
			configuredArtifacts.checked,
			new Set(
				Arr.flatMap(served, (level) =>
					sameLevel(level.content, l.login.base.content) ? [...level.served] : []
				)
			)
		)
		const levelBasis = basisUnder(
			l.owned.base,
			codes,
			derivedFacts(basis.closed, basis.model, unservedFacts.textDomains, unservedFacts.library),
			within
		)
		return Effect.mapBoth(
			fromEngine(
				Engine.flatMap(levelBasis, (b) =>
					Engine.map(
						artifactsOver(b, { kind: "recorded", installed: unservedFacts.params }),
						(planning): { readonly basis: PlanBasis; readonly planning: SchemaArtifacts } => ({
							basis: b,
							planning
						})
					)
				)
			),
			{
				onFailure: refusedAt("workload"),
				onSuccess: (level) => {
					levels.push({ content: l.login.base.content, ...level })
					return level.planning
				}
			}
		)
	}
	const planning = yield* Effect.forEach(logins, (l) =>
		Effect.map(planningOf(l), (artifacts) => ({
			login: l.owned,
			roles: l.login.roles,
			workloads: l.login.workload,
			artifacts
		}))
	)
	/** The readers of every login's roles (engine program/workload/reads.ts RoleReaders): the plan checks each read on
	 * its role's reader, and the served compile reads through the same one, so each check it hands is taken. */
	const readers = new RoleReaders()
	const { plan: programs, frontends } = yield* Effect.mapError(
		fromEngine(
			phased(phases, { name: "workload", of: [] }, () =>
				planWorkload(planning, schema.schema, options, readers, phases)
			)
		),
		(refused) =>
			refused.kind === "role"
				? cliError(
						new ServedRefused({
							declared: schema.declared,
							login: refused.login,
							place: { kind: "role", role: refused.role },
							error: refused.error
						})
					)
				: refusedAt("workload")(refused.error)
	)
	/** The plan's parameter types its programs', and each login's stated beside them (LoginInput `stated`). */
	const workload = {
		...programs,
		params: servedTogether([programs.params, ...Arr.map(logins, (l) => l.login.stated)])
	}
	const params: InstalledSource = { kind: "planned", types: workload.params }
	const { artifacts: servedArtifacts, facts } = yield* Effect.mapError(
		fromEngine(plannedArtifacts(basis, params)),
		refusedAt("workload")
	)
	/**
	 * The artifacts each level below serves its logins over: its basis, the one its logins were planned over, so its law
	 * model is the plan's, under the text domains and library functions the installation's plan records, the
	 * installation's whole set, its programs' parameters cast to the types it records (plannedArtifacts), as its snapshot
	 * records them: every level below compiles under them, as a Db over that level does from the snapshot.
	 */
	const below = yield* Effect.forEach(levels, (level) =>
		Effect.mapBoth(
			fromEngine(
				artifactsOver(
					{ ...level.basis, textDomains: facts.textDomains, library: facts.library },
					{ kind: "recorded", installed: facts.params }
				)
			),
			{
				onFailure: refusedAt("workload"),
				onSuccess: (artifacts) => ({ content: level.content, artifacts })
			}
		)
	)
	const artifactsOf = (l: (typeof logins)[number]): RealityArtifacts<InstalledSource> => {
		if (sameLevel(l.login.base.content, schema.schema.content)) {
			return servedArtifacts
		}
		const level = Arr.findFirst(below, (b) => sameLevel(b.content, l.login.base.content))
		if (Option.isNone(level)) {
			return defect(
				`the artifacts of login ${l.owned.name}'s level, a level its plan planned it over`
			)
		}
		return level.value.artifacts
	}
	const loginsNamed = yield* Effect.forEach(logins, (l) => {
		const artifacts = artifactsOf(l)
		return Effect.mapBoth(fromEngine(namedLogin(l.owned, artifacts.names.levelSchemas)), {
			onFailure: refusedAt("workload"),
			onSuccess: (named) => ({ login: l, named, artifacts })
		})
	})
	const plan = yield* Effect.mapError(
		fromEngine(
			phased(phases, { name: "changes", of: [] }, () =>
				servedWorkload(
					workload,
					Arr.map(loginsNamed, ({ login: l, named, artifacts }) => ({
						name: l.owned.name,
						roles: l.login.roles,
						workload: l.login.workload,
						named,
						artifacts,
						clock: transactionClock,
						planned: frontends,
						views: new RoleViews(artifacts)
					})),
					options,
					readers,
					phases
				)
			)
		),
		(refused) =>
			refused.kind === "workload"
				? refusedAt("workload")(refused.error)
				: cliError(
						new ServedRefused({
							declared: schema.declared,
							login: refused.login,
							...atPlace(refused.refused)
						})
					)
	)
	const basisOf: PlannedLogins = {
		logins: new Map(
			Arr.map(loginsNamed, ({ login: l, artifacts }) => {
				const roles = plan.changes.get(l.owned.name)
				const reads = plan.reads.get(l.owned.name)
				const footprints = plan.footprints.get(l.owned.name)
				if (roles === undefined || reads === undefined || footprints === undefined) {
					defect(`the change and read compile of login ${l.owned.name}, a login of the plan`)
				}
				return [
					l.owned.name,
					{
						artifacts,
						roles,
						reads,
						footprints
					}
				] as const
			})
		)
	}
	const { changes: _certified, reads: _compiled, ...installed } = plan
	return { plan: installed, served: basisOf }
})

/**
 * The history a schema's draft from `previous` drafts its codes from (CodesFrom), under `declared`: each roster the
 * snapshot holds, under the name of the roster it continues as (deploy/snapshot/build.ts rosterFates), the declared
 * handle renames, each checked against `previous` and the schema's rosters before any code is drafted under it
 * (deploy/diff/declared.ts handleRenames, a refusal of the draft), and the spellings `previous` records of its pattern languages
 * (spellingsOf), each language's history as a roster's codes are: a roster's codes are its history, so a handle keeps
 * its code, a renamed one its old one's, a removed one leaves a hole and a new one takes the next.
 */
const codesFrom = (
	schema: CompiledSchema,
	previous: PriorSnapshot,
	declared: Declarations
): Result.Result<CodesFrom, CliError> => {
	const rosters = rostersOf(schema.owned)
	const installed = installedState(previous)
	const fates = rosterFates(
		installed,
		declared,
		Arr.map(rosters, (r) => r.closed)
	)
	const renames = handleRenames(installed, fates, declared, rosters, schema.declared)
	return renames.ok
		? Result.succeed({ previous: fates, renames: renames.value, history: historyOf(installed) })
		: Result.fail(draftRefused(schema.declared, "draft")(renames.error))
}

/**
 * What the draft of a schema's change from `previous` is drafted from: its schema compiled with every installer
 * extension a deployment needs and its logins' workloads' access paths, with the schemas it abandons (abandonedSchemas)
 * and the renames and drops `declared` declares. Everything is compiled under the codes the draft gives the schema's
 * rosters, drafted from `history` (CodesFrom: the codes `previous` records, codesFrom, wherever generate drafts), and
 * an ordered roster declared out of its codes' order is RosterReordered (installationUnder).
 */
const draftInput = Effect.fn("draftInput")(function* (
	schema: CompiledSchema,
	previous: PriorSnapshot,
	history: CodesFrom,
	abandoned: ReadonlyArray<AbandonedSchema>,
	declared: Declarations,
	phases: Phases
): Effect.fn.Return<{ readonly input: DraftInput; readonly served: ServedBasis }, CliError> {
	const compiled = yield* installationUnder(schema, history, phases)
	return {
		input: {
			previous,
			installation: compiled.installation,
			abandoned,
			declared
		},
		served: compiled.served
	}
})

/**
 * The history a schema's codes are drafted from (ir/codes.ts draftCodebook): each roster the previous installation
 * holds with what the draft makes of it, the declared handle renames, and the spelling the history holds of each
 * pattern language: the committed snapshot's.
 */
export interface CodesFrom {
	readonly previous: ReadonlyArray<PreviousRoster>
	readonly renames: RosterRenames
	readonly history: History
}

/**
 * A schema compiled under the codes drafted from `history` (CodesFrom): its installation with every installer extension
 * a deployment needs, which holds its logins' workloads' access, and what each login's served file compiles over. An ordered roster
 * declared out of its codes' order is RosterReordered. The schema's basis is compiled once: the artifacts the workloads'
 * access paths are planned against and the installation the draft installs share one law model and one plan of the
 * closed constants (physical/install/plan.ts installBasis). Each login's programs are compiled once, in the workload
 * plan (plannedLogins), and projected into its served file once the draft lays out its snapshot (eachServedFile). The basis, the
 * logins' plan and the installation are phases reported to `phases` (`basis`, `installation`).
 */
export const installationUnder = Effect.fn("installationUnder")(function* (
	schema: CompiledSchema,
	history: CodesFrom,
	phases: Phases
): Effect.fn.Return<
	{
		readonly installation: Installation
		readonly served: ServedBasis
	},
	CliError
> {
	const { owned, logins } = schema
	const rosters = rostersOf(owned)
	const drafted = draftCodebook(history.previous, history.renames, rosters, history.history)
	if (!drafted.ok) {
		const { roster, earlier, later } = drafted.error
		return yield* cliError(
			new RosterReordered({ declared: schema.declared, roster, earlier, later })
		)
	}
	const codes = drafted.value
	const refusedAt = (step: DraftRefused["step"]) => draftRefused(schema.declared, step)
	/** Each login's programs, with the level its base is. */
	const programs = Arr.map(logins, (l) => ({
		content: l.login.base.content,
		programs: loginPrograms(l)
	}))
	/** The closed imports of each login's programs, with the level its base is (engine schema/reach.ts
	 * servedImportsOf), which the installation stores where admission stores them. */
	const served = Arr.map(programs, (l): ServedLevel => ({
		content: l.content,
		served: servedImportsOf(l.programs)
	}))
	/** What every login's programs reach together (engine schema/reach.ts servedReachOf), over the installation's whole
	 * schema: the derived relations and closed imports it may store, none where it serves no login, which the snapshot
	 * decides the stored ones over, which the snapshot records (deploy/snapshot/types.ts CompileFacts `storedForms`). */
	const reach = servedReachOf(
		owned,
		Arr.flatMap(programs, (l) => l.programs)
	)
	const basis = yield* Effect.mapError(
		fromEngine(phased(phases, { name: "basis", of: [] }, () => installBasis(owned, codes, reach))),
		refusedAt("schema")
	)
	/** The unrepresentable keys the schema's compile met so far, which a refusal of its logins' workloads, met after
	 * them, gives way to (engine core/canonical.ts metFirst). */
	const unrepresentable = basis.model.unrepresentable
	const planned = Arr.isReadonlyArrayNonEmpty(logins)
		? yield* Effect.catch(plannedLogins(schema, basis, served, codes, phases), (refused) =>
				Arr.isReadonlyArrayNonEmpty(unrepresentable)
					? Effect.fail(refusedAt("schema")(unrepresentableKeys(unrepresentable)))
					: Effect.fail(refused)
			)
		: undefined
	const options = completeInstallOptions(
		owned,
		installationsOf(owned),
		Arr.map(logins, (l) => l.owned),
		planned === undefined ? [] : [servedWorkloadExtension(planned.plan)],
		codes,
		schema.planAdvice
	)
	const installation = yield* Effect.mapError(
		fromEngine(
			phased(phases, { name: "installation", of: [] }, () =>
				installationOver(basis, options, phases)
			)
		),
		refusedAt("schema")
	)
	return {
		installation,
		served:
			planned === undefined
				? { kind: "noLogin" }
				: { kind: "logins", ...planned.served, statements: installation.statements }
	}
})

/**
 * A schema's plan as it stands at the plan's end: the planned draft (PlannedDraft), the installation it is planned
 * against, which holds its logins' workloads' access and whose constants check holds the migrations' literal packs to,
 * and what its logins' served files compile over (ServedBasis).
 */
export interface SchemaPlan {
	readonly planned: PlannedDraft
	readonly installation: Installation
	readonly served: ServedBasis
}

/**
 * A schema's change from `previous` planned, its codes drafted from `history` (draftInput, then the pure generator's
 * planMigration, the `draft` phase), and what `keep` keeps of the plan (SchemaPlan) as it ends: the one plan of a
 * schema's change, which generate writes (generateKeeps), check holds the committed files to (check.ts checkedPlan) and a
 * test renders (draftSchemaUnder). What `keep` leaves is unreachable once the plan is made, so the installation and the
 * plan stand beside what a command does next only where it keeps them. Nothing is written.
 */
const plannedUnder = Effect.fn("plannedUnder")(function* <A>(
	schema: CompiledSchema,
	previous: PriorSnapshot,
	history: CodesFrom,
	abandoned: ReadonlyArray<AbandonedSchema>,
	declared: Declarations,
	phases: Phases,
	keep: (plan: SchemaPlan) => A
): Effect.fn.Return<A, CliError> {
	const { input, served } = yield* draftInput(
		schema,
		previous,
		history,
		abandoned,
		declared,
		phases
	)
	const planned = yield* Effect.mapError(
		fromEngine(phased(phases, { name: "draft", of: [] }, () => planMigration(input))),
		draftRefused(schema.declared, "draft")
	)
	return keep({ planned, installation: input.installation, served })
})

/**
 * A schema's change from `previous` under `declared` planned and kept by `keep` (plannedUnder), its codes drafted from
 * those `previous` records (codesFrom).
 */
export const plannedFrom = <A>(
	schema: CompiledSchema,
	previous: PriorSnapshot,
	abandoned: ReadonlyArray<AbandonedSchema>,
	declared: Declarations,
	phases: Phases,
	keep: (plan: SchemaPlan) => A
): Effect.Effect<A, CliError> =>
	codesFrom(schema, previous, declared).pipe(
		Effect.fromResult,
		Effect.flatMap((history) =>
			plannedUnder(schema, previous, history, abandoned, declared, phases, keep)
		)
	)

/** A planned change kept whole, to be rendered (renderedDraft). */
const wholePlan = (plan: SchemaPlan): SchemaPlan => plan

/**
 * A planned change rendered whole, its folder unnamed (the pure generator's draftOf), beside the installation it is
 * planned against and what its logins' served files compile over.
 */
const renderedDraft = (
	plan: SchemaPlan,
	declaredName: string,
	phases: Phases
): Effect.Effect<
	MigrationDraft & { readonly installation: Installation; readonly served: ServedBasis },
	CliError
> =>
	Effect.mapBoth(fromEngine(draftOf(plan.planned, phases)), {
		onFailure: draftRefused(declaredName, "draft"),
		onSuccess: (draft) => ({ ...draft, installation: plan.installation, served: plan.served })
	})

/**
 * The draft of a schema's change from `previous` under `declared`, its folder unnamed and rendered (plannedFrom, then
 * renderedDraft), beside the installation it drafts against: a test's draft of what generate writes. Nothing is written.
 */
export const draftSchema = (
	schema: CompiledSchema,
	previous: PriorSnapshot,
	abandoned: ReadonlyArray<AbandonedSchema>,
	declared: Declarations,
	phases: Phases
): Effect.Effect<
	MigrationDraft & { readonly installation: Installation; readonly served: ServedBasis },
	CliError
> =>
	Effect.flatMap(plannedFrom(schema, previous, abandoned, declared, phases, wholePlan), (plan) =>
		renderedDraft(plan, schema.declared, phases)
	)

/**
 * The draft of a schema's change from `previous` under `declared`, its codes drafted from `history` (plannedUnder, then
 * renderedDraft): a test's draft of an installation whose codes its case states, holes included, which no snapshot
 * before it records (ir/codes.ts keptRosters). Nothing is written.
 */
export const draftSchemaUnder = (
	schema: CompiledSchema,
	previous: PriorSnapshot,
	history: CodesFrom,
	abandoned: ReadonlyArray<AbandonedSchema>,
	declared: Declarations,
	phases: Phases
): Effect.Effect<
	MigrationDraft & { readonly installation: Installation; readonly served: ServedBasis },
	CliError
> =>
	Effect.flatMap(
		plannedUnder(schema, previous, history, abandoned, declared, phases, wholePlan),
		(plan) => renderedDraft(plan, schema.declared, phases)
	)

/** What generate keeps of a schema's plan: the planned draft and what its logins' served files compile over; the
 * installation is left behind at the plan's end. */
const generateKeeps = ({ planned, served }: SchemaPlan): PlannedSchema => ({ planned, served })

/** A schema's draft planned (PlannedDraft), with what its logins' served files compile over (ServedBasis). */
interface PlannedSchema {
	readonly planned: PlannedDraft
	readonly served: ServedBasis
}

/** The texts of a draft's snapshot files, which generate writes, of what they hold (SnapshotFile): the draft's snapshot
 * and the derived runtime facts snapshot.json records. */
export const snapshotFilesOf = (
	schema: CompiledSchema,
	draft: SnapshotFile
): Effect.Effect<SnapshotFiles, CliError> =>
	Effect.mapError(fromEngine(writeSnapshot(draft)), draftRefused(schema.declared, "draft"))

/**
 * Stages a draft's snapshot files (snapshotFilesOf, files.ts stageSnapshotFiles), refused where snapshot.json, which an
 * application imports whole, is past generatedFileMaxBytes (files.ts unsplitWithin), manifest.json laid out in parts
 * within it; returns the entries manifest.json is laid out in. Their texts are written, and held no longer.
 */
const stagedSnapshotFiles = Effect.fn("stagedSnapshotFiles")(function* (
	compiled: CompiledSchema,
	staging: Staging,
	draft: SnapshotFile
): Effect.fn.Return<ReadonlyArray<string>, CliError, FileSystem.FileSystem | Path.Path> {
	const files = yield* snapshotFilesOf(compiled, draft)
	yield* unsplitWithin(
		compiled.declared,
		[{ file: snapshotFileName, text: files.snapshot }],
		generatedFileMaxBytes
	)
	return yield* stageSnapshotFiles(compiled.declared, staging, files, generatedFileMaxBytes)
})

/**
 * Stages `folder` (files.ts stageFolder) and reads what the report states of it (StagedFolder): its SQL files' names,
 * each marker they hold, and the losses and locks its meta.json records.
 */
const stagedFolder = Effect.fn("stagedFolder")(function* (
	schema: ConfiguredSchema,
	staging: Staging,
	folder: MigrationFolder
): Effect.fn.Return<StagedFolder, CliError, FileSystem.FileSystem | Path.Path> {
	yield* stageFolder(schema.declared, staging, folder, generatedFileMaxBytes)
	const staged: StagedFolder = {
		name: folder.name,
		files: Arr.map(folder.files, (f) => f.name),
		markers: Arr.flatMap(folder.files, (f) =>
			Arr.map(findMarkers(new ChunkView(f.text)), (m) => ({
				file: f.name,
				kind: m.kind,
				line: m.line
			}))
		),
		losses:
			folder.meta.kind === "drafted"
				? Arr.flatMap(folder.meta.files, (f) =>
						Arr.flatMap(f.steps, (s) =>
							s.kind === "loss" ? [{ file: f.name, loses: lossText(s.loses) }] : []
						)
					)
				: [],
		locks:
			folder.meta.kind === "drafted"
				? Arr.map(folder.meta.files, (f) => ({ file: f.name, locks: f.locks }))
				: []
	}
	return staged
})

/**
 * A schema's draft as generate holds it once staged (stagedOver), but for its snapshot's files: its snapshot and derived
 * facts, what it changes, with the folder it staged where it changes the schema (stagedFolder), its login files' writes,
 * It holds no text, no plan and nothing the served files compiled over.
 */
interface DraftStaged extends SnapshotFile {
	readonly drafted:
		| { readonly kind: "none" }
		| { readonly kind: "schema"; readonly folder: StagedFolder }
	readonly served: ServedWrites
}

/**
 * A planned draft's folder named by `naming` and the next folder's ordinal, `next`, and rendered (the pure generator's
 * renderMigration, whose rendering reports the `render` phase) and staged (stagedFolder), its texts and its decision
 * record dropped once written; none where the draft changes nothing, whose folder generate writes no file of.
 */
const renderedFolder = Effect.fn("renderedFolder")(function* (
	schema: ConfiguredSchema,
	staging: Staging,
	planned: PlannedDraft,
	naming: FolderNaming,
	next: FolderOrdinal,
	phases: Phases
): Effect.fn.Return<DraftStaged["drafted"], CliError, FileSystem.FileSystem | Path.Path> {
	if (planned.change === "none") {
		return { kind: "none" }
	}
	const folder = yield* fromEngine(renderMigration(planned, naming, next, phases)).pipe(
		Effect.mapError(draftRefused(schema.declared, "draft")),
		Effect.flatMap((rendered) => stagedFolder(schema, staging, rendered.folder))
	)
	return { kind: "schema", folder }
})

/**
 * A planned schema staged, each product made where its inputs first stand and dropped there: the served files compiled
 * under the plan's snapshot and staged as each compiles (stagedServed), what they compile over (ServedBasis: each
 * level's artifacts and each login's ChangeSets) held no longer than the last of them; then the folder rendered and
 * staged (renderedFolder), the plan held no longer than it. A login's served file reads of the draft its snapshot alone,
 * and of the snapshot's facts the plan decides its fingerprint alone (engine render/generate.ts PlannedDraft), so the
 * served files need the plan's snapshot and not its folder, and the folder needs nothing they compile over: the
 * rendering's own transient (every statement printed, every file's text, the decision record) never stands beside what
 * the served files compile over, where the draft rendered the folder beside both (metis's installation at grizzle
 * dfc9f60e: the served files' 515 MB of level artifacts and 70 MB of ChangeSets held through its whole draft).
 */
const stagedOver =
	(
		configured: ConfiguredSchema,
		compiled: CompiledSchema,
		staging: Staging,
		committed: LoginPaths,
		committedFlights: FlightPaths,
		naming: FolderNaming,
		next: FolderOrdinal,
		phases: Phases
	) =>
	(
		schema: PlannedSchema
	): Effect.Effect<DraftStaged, CliError, FileSystem.FileSystem | Path.Path> => {
		const { planned, served } = schema
		return Effect.zipWith(
			stagedServed(
				configured,
				compiled,
				planned,
				served,
				staging,
				committed,
				committedFlights,
				phases
			),
			renderedFolder(configured, staging, planned, naming, next, phases),
			(writes, drafted): DraftStaged => ({
				snapshot: planned.snapshot,
				derived: planned.derived,
				report: planned.report,
				drafted,
				served: writes
			})
		)
	}

/**
 * The snapshot.json text a draft lays out (writeRuntimeSnapshot), as an application's import of the file yields it,
 * decoded once (deploy/snapshot/served.ts decodedSnapshot): what every login's served file compiles under, each at its
 * own level. The text is held no longer than its read. The draft writes the text in this grizzle's format with every
 * derived fact the decode reads, so a text that does not read as JSON, or a value that does not decode, is an internal
 * compiler error.
 */
const runtimeSnapshot = (
	schema: CompiledSchema,
	draft: SnapshotFile
): Effect.Effect<DecodedSnapshot, CliError> =>
	Effect.mapBoth(fromEngine(writeRuntimeSnapshot(draft)), {
		onFailure: draftRefused(schema.declared, "draft"),
		onSuccess: (text) => {
			const read = readJson(text)
			if (!read.ok) {
				defect(`the snapshot.json a draft lays out reads as JSON: ${read.error.expected}`)
			}
			const decoded = decodedSnapshot(read.value)
			if (!decoded.ok) {
				defect(`the snapshot.json a draft lays out decodes as served: ${decoded.error.message}`)
			}
			return decoded.value
		}
	})

/**
 * Each login's served file, in configured order, handed to `sink` as it is compiled: its workload compiled under the
 * snapshot.json text the draft lays out, decoded once for every login (runtimeSnapshot, adapter/served/compile.ts
 * servedEntry), over the artifacts
 * `served` holds for it, its ChangeSets and its reads as the draft's workload plan compiled them (PlannedLogin), each
 * read's served form projected from that one compile, advised by the indexes the snapshot records: a login over the
 * schema's own level over the installation's artifacts, and one over a level below, whose ownership is its own
 * (cli/config.ts compileSchema), over that level's, as the snapshot records them. generate stages them beside the
 * snapshot and check holds the committed ones to them, so both compile every login once, from the one text. A login
 * whose workload does not compile is ServedRefused, at the login, its role or its program; one refused as reading
 * through an index the snapshot does not hold (UninstalledIndex) is a missed index of the draft, whose workload plan
 * asked its installation for an index for every read the login's programs make (program/workload/reads.ts
 * compiledRead), an internal compiler error. The served files are a phase reported to `phases` (`served`), each
 * login's compile a phase inside it (`servedLogin`).
 *
 * Only what `sink` returns is kept: a login's texts are the sink's to write or to compare, and none outlives its sink,
 * where every login's were held until the last was compiled and then until the write (metis's installation from
 * nothing at grizzle dfc9f60e: its 24 logins' served files and OpenAPI documents, 92 MB of text, held at once).
 */
export const eachServedFile = <A, E, R>(
	schema: CompiledSchema,
	draft: SnapshotFile,
	served: ServedBasis,
	phases: Phases,
	sink: (entry: ServedEntry) => Effect.Effect<A, E, R>
): Effect.Effect<ReadonlyArray<A>, CliError | E, R> =>
	Effect.map(servedWithFlights(schema, draft, served, phases, sink), (s) => s.entries)

/**
 * Each login's served file handed to `sink` (eachServedFile), beside the schema's generation of flights they call
 * (cli/flights.ts SchemaFlights): every login's flights compiled first, from which the generation is made, then each
 * login's served file, each write called as the generation names its flight.
 */
export const servedWithFlights = <A, E, R>(
	schema: CompiledSchema,
	draft: SnapshotFile,
	served: ServedBasis,
	phases: Phases,
	sink: (entry: ServedEntry) => Effect.Effect<A, E, R>
): Effect.Effect<
	{ readonly flights: GeneratedFlights; readonly entries: ReadonlyArray<A> },
	CliError | E,
	R
> =>
	phasedEffect(
		phases,
		{ name: "served", of: [] },
		servedEntries(schema, draft, served, phases, sink)
	)

/** The generation the served files of a schema with a login call: its flights' (GeneratedFlights `generation`). */
const generationOf = (flights: GeneratedFlights): FlightGeneration =>
	flights.kind === "generation"
		? flights.generation
		: defect("a schema with a login has a generation of flights")

/** Each login's served file handed to `sink` (eachServedFile), each login's compile a phase reported to `phases`. */
const servedEntries = Effect.fn("eachServedFile")(function* <A, E, R>(
	schema: CompiledSchema,
	draft: SnapshotFile,
	served: ServedBasis,
	phases: Phases,
	sink: (entry: ServedEntry) => Effect.Effect<A, E, R>
): Effect.fn.Return<
	{ readonly flights: GeneratedFlights; readonly entries: ReadonlyArray<A> },
	CliError | E,
	R
> {
	const snapshot = yield* runtimeSnapshot(schema, draft)
	const logins = served.kind === "noLogin" ? [] : schema.logins
	const plannedOf = (login: (typeof schema.logins)[number]): PlannedServed => {
		const planned = served.kind === "noLogin" ? undefined : served.logins.get(login.owned.name)
		if (planned === undefined) {
			return defect(`the plan of login ${login.owned.name}, a login of the configuration`)
		}
		return {
			artifacts: planned.artifacts,
			changes: planned.roles,
			reads: planned.reads,
			footprints: planned.footprints
		}
	}
	const refused =
		(login: (typeof schema.logins)[number]) =>
		(refusal: ServedRefusal): CliError => {
			if (isCompileError(refusal.error) && refusal.error.reason._tag === "UninstalledIndex") {
				defect(
					`a missed index: the draft's own snapshot.json holds every index its workload plan asked for, so ${login.owned.name}'s compile under it reads through none it lacks: ${refusal.error.message}`
				)
			}
			return cliError(
				new ServedRefused({
					declared: schema.declared,
					login: login.login.desc.name,
					place: refusal.place,
					error: refusal.error
				})
			)
		}
	const loginFlights = yield* Effect.forEach(logins, (login) =>
		Effect.mapError(servedFlights(login, snapshot, plannedOf(login)), refused(login))
	)
	const flights: GeneratedFlights =
		served.kind === "logins" && Arr.isReadonlyArrayNonEmpty(loginFlights)
			? yield* schemaFlights(schema.declared, draft, snapshot, served.statements, loginFlights)
			: { kind: "none" }
	const entries = yield* Effect.forEach(logins, (login) => {
		const compiled = Effect.mapError(
			phasedEffect(
				phases,
				{ name: "servedLogin", of: [login.owned.name] },
				servedEntry(login, snapshot, plannedOf(login), generationOf(flights))
			),
			refused(login)
		)
		return Effect.flatMap(compiled, sink)
	})
	return { flights, entries }
})

/** The name of the login `login`'s file of `kind` in its served directory, `<login><extension>` (files.ts loginFiles). */
const besideName = (kind: "served" | "loader" | "declaration", login: string): string =>
	`${login}${loginFiles[kind].extension}`

/**
 * The served module of the login `login`, `served/<login>.ts` beside its served file, of a schema whose configuration's
 * file it imports as `configModule` (installations.ts ConfiguredSchema): the module an application imports for the
 * login, `import Web from "./migrations/blog/served/web.ts"`, its default export the served login (servedLogin) typed as
 * the configuration's login of its name (LoginNamed), the configuration's type imported alone (`import type`), so no
 * schema module is evaluated. It is TypeScript a program checks and Node runs by type stripping, erasable syntax alone,
 * every import of it static by a written specifier, as a consumer's lint holds every module to. It imports its served
 * file through the file's loader (servedLoaderText), whose declaration (servedDeclarationText) TypeScript reads in the
 * loader's place, so a program that holds the module holds the declaration's `unknown` and neither parses the file's
 * JSON nor makes its type: a served file is megabytes of JSON, and a JSON module that enters a program costs it the
 * file's whole literal type.
 */
export const servedModuleText = (login: string, configModule: string): TextChunks =>
	chunksOf(
		wellFormed(
			Arr.join(
				[
					"/**",
					` * The served workload of login ${login}, its served file ${besideName("served", login)}, typed as the configuration's login of its`,
					" * name: an application imports it whole. It imports the file through its loader, which TypeScript reads as its",
					` * declaration ${besideName("declaration", login)}, so no TypeScript program parses its JSON. Written by grizzle generate;`,
					" * grizzle check holds it to the compile.",
					" */",
					'import * as gRuntime from "@bjornpagen/grizzle/runtime"',
					'import { Result } from "effect"',
					`import type config from ${jsonText(configModule)}`,
					`import file from ${jsonText(`./${besideName("loader", login)}`)}`,
					"",
					`const login = ${jsonText(login)}`,
					"",
					"export default Result.getOrThrow(gRuntime.servedLogin<typeof config, typeof login>(file, login))",
					""
				],
				"\n"
			)
		)
	)

/**
 * The loader of the login `login`'s served file, `served/<login>.json.mjs` beside it: the one module that imports the
 * file's JSON, by the import attribute Node reads, its default export the file's value, which the served module
 * (servedModuleText) imports. It is JavaScript, and TypeScript resolves its declaration (servedDeclarationText) before
 * it under every module resolution, whether or not a program admits JavaScript, so no program reads it.
 */
export const servedLoaderText = (login: string): TextChunks =>
	chunksOf(
		wellFormed(
			Arr.join(
				[
					"/**",
					` * The loader of login ${login}'s served file ${besideName("served", login)}, the one module that imports its JSON, which TypeScript`,
					` * reads as its declaration ${besideName("declaration", login)}, so no TypeScript program parses it. Written by grizzle generate;`,
					" * grizzle check holds it to the compile.",
					" */",
					`import file from ${jsonText(`./${besideName("served", login)}`)} with { type: "json" }`,
					"",
					"export default file",
					""
				],
				"\n"
			)
		)
	)

/**
 * The declaration of the login `login`'s loader (servedLoaderText), `served/<login>.json.d.mts` beside it, which
 * TypeScript reads in the loader's place: its default export `unknown`, so a program that holds the served module types
 * the served file without parsing it, and servedLogin reads the value at run time (served/json.ts servedFile).
 */
export const servedDeclarationText = (login: string): TextChunks =>
	chunksOf(
		wellFormed(
			Arr.join(
				[
					"/**",
					` * The declaration TypeScript reads for login ${login}'s loader ${besideName("loader", login)}: its served file ${besideName("served", login)} as unknown,`,
					" * which grizzle's runtime reads, so no TypeScript program parses its JSON. Written by grizzle generate; grizzle",
					" * check holds it to the compile.",
					" */",
					"declare const file: unknown",
					"",
					"export default file",
					""
				],
				"\n"
			)
		)
	)

/**
 * The text of a login's file of each kind its compile gives, of the schema `schema`: its served file's; the three files
 * of its served module, the module's (servedModuleText), its loader's (servedLoaderText) and its loader's declaration's
 * (servedDeclarationText); or its OpenAPI document's.
 */
const loginTexts: {
	readonly [K in LoginFileKind]: (schema: ConfiguredSchema, entry: ServedEntry) => TextChunks
} = {
	served: (_, entry) => entry.text,
	module: (schema, entry) => servedModuleText(entry.login, schema.configModule),
	loader: (_, entry) => servedLoaderText(entry.login),
	declaration: (_, entry) => servedDeclarationText(entry.login),
	openapi: (_, entry) => entry.openapi
}

/** The text of a login's file of `kind` its compile gives, of the schema `schema` (loginTexts). */
export const loginText = (
	schema: ConfiguredSchema,
	entry: ServedEntry,
	kind: LoginFileKind
): TextChunks => loginTexts[kind](schema, entry)

/** What staging one login's files did (stageServed): the login, and whether its file of each kind was staged. */
interface LoginStaged {
	readonly login: string
	readonly staged: { readonly [K in LoginFileKind]: boolean }
}

/**
 * A sink of the served files (eachServedFile) staging each login's file of each kind (files.ts stageLoginFile) where
 * `committed` holds none of it or the committed one's bytes part from its text, each committed file read a block at a
 * time and held to the text as it is read (adapter/boundary/files.ts matchesFile), never read whole; the login's files,
 * each imported whole by an application, are refused first where one is past generatedFileMaxBytes (files.ts
 * unsplitWithin).
 */
const stageServed =
	(schema: ConfiguredSchema, staging: Staging, committed: LoginPaths) =>
	(entry: ServedEntry): Effect.Effect<LoginStaged, CliError, FileSystem.FileSystem | Path.Path> =>
		Effect.gen(function* () {
			yield* unsplitWithin(
				schema.declared,
				Arr.map(loginFileKinds, (kind) => ({
					file: loginFiles[kind].path(entry.login),
					text: loginText(schema, entry, kind)
				})),
				generatedFileMaxBytes
			)
			const staged = Effect.fn("stagedLoginFile")(function* (kind: LoginFileKind) {
				const text = loginText(schema, entry, kind)
				const path = committed[kind].get(entry.login)
				const parting =
					path === undefined
						? { kind: "absent" as const }
						: yield* Effect.mapError(matchesFile(path, text), (cause) =>
								cliError(
									new TreeUnread({
										declared: schema.declared,
										directory: schema.directory,
										failure: fileFailure(cause, schema.directory)
									})
								)
							)
				if (parting.kind === "same") {
					return false
				}
				yield* stageLoginFile(schema.declared, kind, staging, entry.login, text)
				return true
			})
			return {
				login: entry.login,
				staged: yield* Effect.all(Rec.map(loginFiles, (_, kind) => staged(kind)))
			}
		})

/**
 * Each login's served file and OpenAPI document of `served`, compiled under the draft (eachServedFile), staged where the
 * directory holding the committed files `committed` does not hold its text (stageServed), and what that does to the
 * directories, by kind (ServedWrites): the files staged, and the file of each login the configuration no longer lists,
 * removed.
 */
const stagedServed = Effect.fn("stagedServed")(function* (
	configured: ConfiguredSchema,
	compiled: CompiledSchema,
	draft: SnapshotFile,
	served: ServedBasis,
	staging: Staging,
	committed: LoginPaths,
	committedFlights: FlightPaths,
	phases: Phases
): Effect.fn.Return<ServedWrites, CliError, FileSystem.FileSystem | Path.Path> {
	const { entries: staged, flights } = yield* servedWithFlights(
		compiled,
		draft,
		served,
		phases,
		stageServed(configured, staging, committed)
	)
	const listed = new Set(Arr.map(staged, (s) => s.login))
	const writes = (kind: LoginFileKind): LoginWrites => ({
		write: Arr.flatMap(staged, (s) => (s.staged[kind] ? [s.login] : [])),
		remove: Arr.filter(Arr.fromIterable(committed[kind].keys()), (login) => !listed.has(login))
	})
	return {
		...Rec.map(loginFiles, (_, kind) => writes(kind)),
		flights: yield* stagedFlights(configured, staging, committedFlights, flights)
	}
})

/**
 * Stages a schema's flight files (files.ts stageFlightFiles) where `committed` holds none or the bytes of one part from
 * its text, each committed file held to its text a block at a time (matchesFile): `staged`, all three written again
 * together, else `held`; a schema of no login, which has none, `removed` where `committed` holds some, else `held`.
 */
const stagedFlights = Effect.fn("stagedFlights")(function* (
	schema: ConfiguredSchema,
	staging: Staging,
	committed: FlightPaths,
	flights: GeneratedFlights
) {
	if (flights.kind === "none") {
		return committed.kind === "present" ? ("removed" as const) : ("held" as const)
	}
	if (committed.kind === "present") {
		const parted = yield* Effect.forEach(flightFileKinds, (kind) =>
			Effect.mapError(matchesFile(committed.paths[kind], flights.texts[kind]), (cause) =>
				cliError(
					new TreeUnread({
						declared: schema.declared,
						directory: schema.directory,
						failure: fileFailure(cause, schema.directory)
					})
				)
			)
		)
		if (Arr.every(parted, (p) => p.kind === "same")) {
			return "held" as const
		}
	}
	yield* stageFlightFiles(schema.declared, staging, flights.texts)
	return "staged" as const
})

/**
 * Whether a draft that changes nothing writes the snapshot's files again: one crossed from an older format, which its
 * files record (committed.ts DraftedCommitted), or one whose derived facts or record are not the compile's
 * (build.ts derivedHolds, recordHolds); never the empty snapshot, which is no file.
 */
const rewritten = (
	committed: DraftedCommitted,
	generated: Parameters<typeof derivedHolds>[1] & { readonly snapshot: DeploySnapshot }
): boolean => {
	switch (committed.kind) {
		case "empty":
			return false
		case "crossed":
			return true
		case "files":
			return (
				!derivedHolds(committed, generated) || !recordHolds(committed.snapshot, generated.snapshot)
			)
	}
}

/**
 * What a schema's draft reads of its directory: what it commits (committed.ts draftedCommitted), the ordinal its
 * next folder takes (ledger/ordinal.ts ordinalAfter), and the paths of its login files. The committed folders' texts are read to hold
 * the chain to the snapshot and held no longer than that.
 */
const committedState = Effect.fn("committedState")(function* (
	schema: ConfiguredSchema,
	listing: MigrationsListing
) {
	const tree = yield* readSchemaTree(schema.declared, schemaDirectory(listing, schema))
	const committed = yield* draftedCommitted(schema, tree)
	const chain = yield* continuedChain(schema, tree, committed.snapshot)
	const next = ordinalAfter(chain.ordinals)
	return { committed, next, logins: tree.logins, flights: tree.flights }
})

/**
 * One schema's draft over the run's listing of the migrations directory (files.ts listMigrations) and the schemas a
 * first draft abandons (abandonedSchemas), every file of it staged as it is made in a staging area of the scope's
 * (files.ts stagingArea), made once the schema's directory is read, so a directory the reading refuses is refused as it
 * is (StagedDraft); nothing is put in place.
 */
const draftFor = Effect.fn("draftFor")(function* (
	config: LoadedConfig,
	schema: ConfiguredSchema,
	options: GenerateOptions,
	listing: MigrationsListing,
	abandoned: ReadonlyArray<AbandonedSchema>
): Effect.fn.Return<StagedDraft, CliError, FileSystem.FileSystem | Path.Path | Scope.Scope> {
	const { committed, next, logins, flights } = yield* committedState(schema, listing)
	const staging = yield* stagingArea(schema.declared, schema.directory, config.migrations)
	const previous = committed.snapshot
	const mode = options.mode
	if (mode.kind === "custom") {
		if (previous.kind === "empty") {
			return yield* cliError(new CustomBeforeInstall({ declared: schema.declared }))
		}
		const folder = yield* fromEngine(
			customMigration({ snapshot: previous, name: mode.name, ordinal: next })
		).pipe(
			Effect.mapError(draftRefused(schema.declared, "custom")),
			Effect.flatMap((made) => stagedFolder(schema, staging, made))
		)
		return {
			schema,
			staging,
			folder,
			fingerprint: previous.fingerprint,
			served: noServedWrites,
			kind: "custom"
		} satisfies StagedDraft
	}
	const compiled = yield* Effect.fromResult(
		phased(options.phases, { name: "build", of: [] }, () => compileSchema(schema))
	)
	const generated = yield* Effect.flatMap(
		plannedFrom(
			compiled,
			previous,
			previous.kind === "empty" ? abandoned : [],
			mode.declared,
			options.phases,
			generateKeeps
		),
		stagedOver(schema, compiled, staging, logins, flights, mode.naming, next, options.phases)
	)
	const { served } = generated
	if (generated.drafted.kind === "none") {
		return rewritten(committed, generated)
			? ({
					schema,
					staging,
					fingerprint: previous.fingerprint,
					manifest: yield* stagedSnapshotFiles(compiled, staging, generated),
					served,
					kind: "rederived"
				} satisfies StagedDraft)
			: ({
					schema,
					staging,
					fingerprint: previous.fingerprint,
					served,
					kind: "unchanged"
				} satisfies StagedDraft)
	}
	return {
		schema,
		staging,
		folder: generated.drafted.folder,
		fingerprint: generated.snapshot.fingerprint,
		manifest: yield* stagedSnapshotFiles(compiled, staging, generated),
		served,
		kind: "drafted"
	} satisfies StagedDraft
})

/**
 * The schemas a schema's first draft abandons: each directory of the migrations directory as its listing found it
 * (files.ts listMigrations), holding a snapshot.json, of a schema the configuration no longer lists. A schema renamed
 * in code is a new PostgreSQL schema, which the draft creates empty, and the old one is never migrated again; only the
 * reviewer knows which was meant, so the draft starts the schema under the loss of their rows, a decision the reviewer
 * makes (diff/plan.ts Loss). The run reads them once, for every schema's first draft (generateMigrations).
 */
const abandonedSchemas = Effect.fn("abandonedSchemas")(
	function* (
		config: LoadedConfig,
		listing: MigrationsListing
	): Effect.fn.Return<
		ReadonlyArray<AbandonedSchema>,
		PlatformError.PlatformError,
		FileSystem.FileSystem | Path.Path
	> {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const configured = new Set<string>(Arr.map(config.schemas, (s) => s.ident))
		const abandoned: Array<AbandonedSchema> = []
		for (const entry of listing) {
			if (
				entry.kind === "directory" &&
				!configured.has(entry.name) &&
				(yield* fs.exists(path.join(entry.path, snapshotFileName)))
			) {
				abandoned.push({
					schema: entry.name,
					directory: path.relative(config.directory, entry.path)
				})
			}
		}
		return abandoned
	},
	(effect, config) =>
		Effect.mapError(effect, (cause) =>
			cliError(
				new MigrationsUnread({
					directory: config.migrations,
					failure: fileFailure(cause, config.migrations)
				})
			)
		)
)

/** Puts a staged draft in place: its folder whole, then its snapshot, then its served files and OpenAPI documents. */
const commitDraft = Effect.fn("commitDraft")(function* (
	draft: StagedDraft,
	placed: Placed
): Effect.fn.Return<SchemaGenerateReport, CliError, FileSystem.FileSystem | Path.Path> {
	const { schema } = draft
	const schemaWritten = yield* commitSchemaDraft(draft, placed)
	const files = yield* Effect.forEach(loginFileKinds, (kind) =>
		commitLoginFiles(
			schema.declared,
			kind,
			draft.staging,
			draft.served[kind].write,
			draft.served[kind].remove,
			placed
		)
	)
	const written = Arr.flatMap(files, (f) => f.written)
	const removed = Arr.flatMap(files, (f) => f.removed)
	const flights = yield* commitFlightFiles(
		schema.declared,
		draft.staging,
		draft.served.flights,
		placed
	)
	return {
		...schemaWritten,
		schema: schema.declared,
		ident: schema.ident,
		fingerprint: draft.fingerprint,
		served: written,
		unserved: removed,
		flights
	}
})

/** Puts a staged draft's folder in place whole, then its snapshot, by its kind. */
const commitSchemaDraft = Effect.fn("commitSchemaDraft")(function* (
	draft: StagedDraft,
	placed: Placed
): Effect.fn.Return<Written, CliError, FileSystem.FileSystem | Path.Path> {
	const declared = draft.schema.declared
	switch (draft.kind) {
		case "unchanged":
			return { kind: "unchanged" }
		case "rederived":
			return {
				kind: "rederived",
				snapshotPaths: yield* commitSnapshotFiles(declared, draft.staging, draft.manifest, placed)
			}
		case "custom":
			return {
				kind: "custom",
				folder: draft.folder,
				path: yield* commitFolder(declared, draft.staging, draft.folder.name, placed)
			}
		case "drafted":
			return {
				kind: "drafted",
				folder: draft.folder,
				path: yield* commitFolder(declared, draft.staging, draft.folder.name, placed),
				snapshotPaths: yield* commitSnapshotFiles(declared, draft.staging, draft.manifest, placed)
			}
	}
})

/**
 * Every selected schema drafted, over the migrations directory listed once as the run starts (files.ts listMigrations)
 * and the schemas a first draft abandons read once off that listing (abandonedSchemas), each in a staging area of its
 * own (files.ts stagingArea), each file staged as its text is made, then every draft put in place, schema by schema,
 * once every one has drafted: a schema the compiler refuses leaves no file of any schema in place, and the staging
 * areas are removed as the command ends, whatever it did.
 */
export const generateMigrations = Effect.fn("generate")(function* (
	config: LoadedConfig,
	options: GenerateOptions
): Effect.fn.Return<
	ReadonlyArray<SchemaGenerateReport>,
	CliError,
	FileSystem.FileSystem | Path.Path
> {
	const listing = yield* listMigrations(config.migrations)
	const abandoned = yield* abandonedSchemas(config, listing)
	return yield* Effect.scoped(
		Effect.gen(function* () {
			const drafts: Array<StagedDraft> = []
			for (const s of options.schemas) {
				const draft = yield* phasedEffect(
					options.phases,
					{ name: "schema", of: [s.declared] },
					draftFor(config, s, options, listing, abandoned)
				)
				drafts.push(draft)
			}
			const reports: Array<SchemaGenerateReport> = []
			const placed: Placed = []
			for (const d of drafts) {
				const report = yield* phasedEffect(
					options.phases,
					{ name: "write", of: [d.schema.declared] },
					commitDraft(d, placed)
				)
				reports.push(report)
			}
			return reports
		})
	)
})
