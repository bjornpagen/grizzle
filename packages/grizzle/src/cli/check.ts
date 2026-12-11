import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import {
	Array as Arr,
	Effect,
	type FileSystem,
	Option,
	Order,
	Path,
	type PlatformError,
	Record as Rec,
	Result
} from "effect"
import { matchesFile, readText } from "#adapter/boundary/files.ts"
import type { ServedEntry } from "#adapter/served/compile.ts"
import type { Committed, Installation } from "#cli/committed.ts"
import { type CliError, cliError, fileFailure, renderedReason, TreeUnread } from "#cli/errors.ts"
import {
	type CheckFinding,
	checkCommitted,
	finding,
	type PackStatement,
	packFindings,
	type PlainKind,
	type SchemaCheck
} from "#cli/files-check.ts"
import {
	flightFileKinds,
	flightFiles,
	type FlightPaths,
	flightsDirectory,
	listMigrations,
	type LoginFileKind,
	type LoginPaths,
	loginFileKinds,
	loginFiles,
	type MigrationsListing,
	type SchemaDirectory,
	schemaDirectory
} from "#cli/files.ts"
import type { GeneratedFlights } from "#cli/flights.ts"
import {
	loginText,
	plannedFrom,
	type SchemaPlan,
	type ServedBasis,
	servedWithFlights
} from "#cli/generate.ts"
import {
	type CompiledSchema,
	type ConfiguredSchema,
	compileSchema,
	type LoadedConfig
} from "#cli/installations.ts"
import { phasedEffect } from "#cli/phases.ts"
import { refusalText } from "#cli/refusals.ts"
import { LoginName, type Phases, phased } from "#compiler/plan/common.ts"
import { installedState } from "#compiler/plan/migrate.ts"
import {
	accessDrift,
	accessDriftText,
	namedSpelling,
	noDeclarations,
	type PlannedDraft,
	servedDifference,
	servedPartingText
} from "#compiler/plan/migration.ts"
import { derivedHolds, recordHolds } from "#compiler/plan/serve.ts"

/**
 * The findings of a file of a login's served module, each its own file (files.ts loginFiles `module`, `loader`,
 * `declaration`), each named as the served module's, at its own path.
 */
const moduleRules = {
	missing: "moduleMissing",
	stale: "moduleStale",
	extra: "moduleExtra",
	parting: () => Effect.succeed(Option.none<string>())
} as const

/**
 * The findings of one kind of login file, each by the refusal it names, and how a stale file's problem is told: a
 * served file by where its values first part from the compile's (served/compile.ts servedDifference), the committed
 * file read for it as its chunks (files.ts readText).
 */
const loginRules = {
	served: {
		missing: "servedMissing",
		stale: "servedStale",
		extra: "servedExtra",
		parting: (expected: TextChunks, path: string) =>
			readText(path).pipe(
				Effect.map((committed) =>
					Option.some(servedPartingText(servedDifference(expected, committed)))
				),
				Effect.catchTag("NotUtf8", () => Effect.succeedSome("its bytes are no UTF-8 text"))
			)
	},
	module: moduleRules,
	loader: moduleRules,
	declaration: moduleRules,
	openapi: {
		missing: "documentMissing",
		stale: "documentStale",
		extra: "documentExtra",
		parting: () => Effect.succeed(Option.none<string>())
	}
} as const satisfies {
	readonly [K in LoginFileKind]: {
		readonly missing: PlainKind
		readonly stale: PlainKind
		readonly extra: PlainKind
		readonly parting: (
			expected: TextChunks,
			path: string
		) => Effect.Effect<Option.Option<string>, PlatformError.PlatformError, FileSystem.FileSystem>
	}
}

/**
 * The finding of a login's committed file of `kind`, at `path` in `committed` where it lies relative to `cwd`
 * (`where`), against the one generate writes under the draft's snapshot, `entry`'s: none for a file whose bytes are its
 * text's, read a block at a time and held to the text as it is read (files.ts matchesFile), one for a file whose bytes
 * part from it, and one for a login with none. A file that cannot be read is no finding: it fails the check
 * (TreeUnread), as a directory that cannot be read does (checkCommitted).
 */
const loginFinding = (
	schema: ConfiguredSchema,
	kind: LoginFileKind,
	entry: ServedEntry,
	committed: ReadonlyMap<string, string>,
	where: (login: string) => string
): Effect.Effect<ReadonlyArray<CheckFinding>, TreeUnread, FileSystem.FileSystem> => {
	const rules = loginRules[kind]
	const path = committed.get(entry.login)
	const expected = loginText(schema, entry, kind)
	if (path === undefined) {
		return Effect.succeed([
			finding(
				schema,
				rules.missing,
				where(entry.login),
				`login ${entry.login}: ${refusalText[rules.missing].problem}`
			)
		])
	}
	const stale = Effect.flatMap(matchesFile(path, expected), (parting) =>
		parting.kind === "same"
			? Effect.succeed([])
			: Effect.map(rules.parting(expected, path), (part) => [
					finding(
						schema,
						rules.stale,
						where(entry.login),
						`login ${entry.login}, ${Option.match(part, {
							onNone: () => "",
							onSome: (text) => `${text}: `
						})}${refusalText[rules.stale].problem}`
					)
				])
	)
	return Effect.catchTag(stale, "PlatformError", (cause) =>
		Effect.fail(
			new TreeUnread({
				declared: schema.declared,
				directory: path,
				failure: fileFailure(cause, path)
			})
		)
	)
}

/**
 * The findings of a schema's committed flight files (files.ts flightFiles) against the ones generate writes, `flights`:
 * one for a schema of no login that holds some, one for a schema of a login with none, and one for each file whose bytes
 * part from its text, read a block at a time and held to
 * it as it is read (matchesFile), at its path relative to `cwd` (`where`). Since every served file names the
 * generation's schema, a served file whose generation is not flights/manifest.json's is the stale finding of one of
 * them, or both.
 */
const flightsFindings = (
	schema: ConfiguredSchema,
	flights: GeneratedFlights,
	committed: FlightPaths,
	where: (file: string) => string
): Effect.Effect<ReadonlyArray<CheckFinding>, CliError, FileSystem.FileSystem> => {
	if (flights.kind === "none") {
		return Effect.succeed(
			committed.kind === "absent"
				? []
				: [finding(schema, "flightsExtra", where(""), refusalText.flightsExtra.problem)]
		)
	}
	if (committed.kind === "absent") {
		return Effect.succeed([
			finding(schema, "flightsMissing", where(""), refusalText.flightsMissing.problem)
		])
	}
	const stale = Effect.map(
		Effect.forEach(flightFileKinds, (kind) =>
			Effect.map(matchesFile(committed.paths[kind], flights.texts[kind]), (parting) =>
				parting.kind === "same"
					? []
					: [
							finding(
								schema,
								"flightsStale",
								where(flightFiles[kind]),
								`${flightFiles[kind]}: ${refusalText.flightsStale.problem}`
							)
						]
			)
		),
		Arr.flatten
	)
	return Effect.catchTag(stale, "PlatformError", (cause) =>
		new TreeUnread({
			declared: schema.declared,
			directory: committed.paths.manifest,
			failure: fileFailure(cause, committed.paths.manifest)
		}).pipe(cliError, Effect.fail)
	)
}

/** The findings of each committed login file of `kind` of a login the configuration does not list, in login order. */
const extraFindings = (
	schema: ConfiguredSchema,
	kind: LoginFileKind,
	listed: ReadonlySet<string>,
	committed: ReadonlyMap<string, string>,
	where: (login: string) => string
): ReadonlyArray<CheckFinding> =>
	Arr.map(
		Arr.sort(
			Arr.filter(Arr.fromIterable(committed.keys()), (login) => !listed.has(login)),
			Order.String
		),
		(login) =>
			finding(
				schema,
				loginRules[kind].extra,
				where(login),
				`login ${login}: ${refusalText[loginRules[kind].extra].problem}`
			)
	)

/**
 * What check keeps of a schema's plan (generate.ts SchemaPlan) as the plan ends: what it changes, its snapshot, the
 * derived facts and the report snapshot.json records, which its findings and the served files read, what the served
 * files compile over, and each literal pack of `packs` held to the planned installation (packFindings), the one thing
 * check reads of the installation. The plan (every step's statement as its tree), its advised files, what its rendering
 * reads and the installation are left behind as the plan ends, never held through the served files' compile (edullm's
 * qti App at hub 5374a0575: the plan alone 217 MB of the 2.2 GB live as the served phase starts). check renders no
 * folder.
 */
export interface CheckedPlan extends Pick<
	PlannedDraft,
	"change" | "snapshot" | "derived" | "report"
> {
	readonly served: ServedBasis
	readonly packs: ReadonlyArray<CheckFinding>
}

/** What check keeps of a schema's plan (CheckedPlan), its literal packs `packs` held to the planned installation. */
export const checkedPlan =
	(schema: Installation, packs: ReadonlyArray<PackStatement>) =>
	(plan: SchemaPlan): CheckedPlan => ({
		change: plan.planned.change,
		snapshot: plan.planned.snapshot,
		derived: plan.planned.derived,
		report: plan.planned.report,
		served: plan.served,
		packs: packFindings(schema, packs, { kind: "installation", installation: plan.installation })
	})

/**
 * The findings of a plan the compiler refused, by its reason: a roster reordered, a drop no declaration states, or any
 * other refusal of the compile, its call site spelled from the project root (renderedReason).
 */
const refusedFinding = (
	schema: ConfiguredSchema,
	refused: CliError,
	root: string
): CheckFinding => {
	const reason = refused.reason
	if (reason._tag === "RosterReordered") {
		return finding(
			schema,
			"rosterReordered",
			schema.declared,
			`${reason.message}: ${refusalText.rosterReordered.problem}`
		)
	}
	if (reason._tag === "DraftRefused" && reason.error.reason._tag === "UndeclaredDrop") {
		return finding(
			schema,
			"undeclaredDrop",
			schema.declared,
			`${namedSpelling(reason.error.reason.dropped)}: ${refusalText.undeclaredDrop.problem}`
		)
	}
	return finding(
		schema,
		"compile",
		schema.declared,
		`${refusalText.compile.problem}: ${renderedReason(refused, root)}`
	)
}

/**
 * The findings of a plan against the committed snapshot `recorded`: each workload program whose access moved, an
 * ungenerated change where none did, and, where the plan changes nothing, derived facts or a record snapshot.json does
 * not hold as the compile does.
 */
const planFindings = (
	schema: ConfiguredSchema,
	recorded: Committed,
	plan: CheckedPlan
): ReadonlyArray<CheckFinding> => {
	const committedWorkload = installedState(recorded.snapshot).workload
	const current = plan.snapshot.workload
	const logins: ReadonlyArray<LoginName> = Arr.map(
		Arr.sort(Arr.dedupe([...Rec.keys(committedWorkload), ...Rec.keys(current)]), Order.String),
		LoginName
	)
	const drifts = Arr.flatMap(logins, (login) => {
		const programs = Option.getOrElse(Rec.get(current, login), () => ({}))
		return Arr.map(accessDrift(committedWorkload, login, programs), (d) =>
			accessDriftText(login, d)
		)
	})
	const at = (kind: PlainKind, problem: string): CheckFinding =>
		finding(schema, kind, schema.declared, problem)
	const unchangedFiles = plan.change === "none" && recorded.kind === "files"
	return [
		...Arr.map(drifts, (drift) =>
			at("workloadAccess", `${drift}: ${refusalText.workloadAccess.problem}`)
		),
		...(drifts.length === 0 && plan.change === "schema"
			? [at("ungenerated", refusalText.ungenerated.problem)]
			: []),
		...(unchangedFiles && !derivedHolds(recorded, plan)
			? [at("derivedFacts", refusalText.derivedFacts.problem)]
			: []),
		...(unchangedFiles && !recordHolds(recorded.snapshot, plan.snapshot)
			? [at("manifestRecord", refusalText.manifestRecord.problem)]
			: [])
	]
}

/**
 * Every login's workload compiled under the snapshot the plan lays out, as generate compiles it (generate.ts
 * servedWithFlights), and the committed files of each kind held to it, each login's as it is compiled (loginFinding),
 * then the files of logins the configuration does not list (extraFindings), and the schema's committed flights held to
 * its generation (flightsFindings); a login the compiler refuses is one finding. A
 * committed file that cannot be read fails the check (TreeUnread), never a finding.
 */
const servedFindings = Effect.fn("servedFindings")(function* (
	schema: ConfiguredSchema,
	compiled: CompiledSchema,
	plan: CheckedPlan,
	committed: LoginPaths,
	flights: FlightPaths,
	cwd: string,
	root: string,
	phases: Phases
): Effect.fn.Return<ReadonlyArray<CheckFinding>, CliError, FileSystem.FileSystem | Path.Path> {
	const paths = yield* Path.Path
	const where = (kind: LoginFileKind) => (login: string) =>
		paths.relative(cwd, Arr.join([schema.directory, loginFiles[kind].path(login)], "/"))
	const served = yield* servedWithFlights(compiled, plan, plan.served, phases, (entry) =>
		Effect.map(
			Effect.all(
				Rec.map(loginFiles, (_, kind) =>
					loginFinding(schema, kind, entry, committed[kind], where(kind))
				)
			),
			(found) => ({ login: entry.login, found })
		)
	).pipe(
		Effect.map(Result.succeed),
		Effect.catchTag("CliError", (refused) => refused.pipe(Result.fail, Effect.succeed)),
		Effect.mapError(cliError)
	)
	if (Result.isFailure(served)) {
		return [
			finding(
				schema,
				"compile",
				schema.declared,
				`${refusalText.compile.problem}: ${renderedReason(served.failure, root)}`
			)
		]
	}
	const listed = new Set(Arr.map(served.success.entries, (s) => s.login))
	return [
		...Arr.flatMap(loginFileKinds, (kind) => [
			...Arr.flatMap(served.success.entries, (login) => login.found[kind]),
			...extraFindings(schema, kind, listed, committed[kind], where(kind))
		]),
		...(yield* flightsFindings(schema, served.success.flights, flights, (file) =>
			paths.relative(cwd, Arr.join([schema.directory, flightsDirectory, file], "/"))
		))
	]
})

/**
 * One compiled schema's findings: its committed files' (checkCommitted); then, where its snapshot reads, the plan of its
 * change from the committed snapshot, made as generate makes it and never rendered (generate.ts plannedFrom, kept as
 * checkedPlan): each literal pack held to the planned installation, then the plan's findings against the committed
 * snapshot (planFindings) and the committed served files' (servedFindings); or, where the compiler refuses the plan, each
 * literal pack held to the digest and row count it states, and the refusal's finding (refusedFinding). Where the snapshot
 * does not read, each literal pack held to what it states.
 */
const checkSchema = Effect.fn("checkSchema")(function* (
	schema: ConfiguredSchema,
	directory: SchemaDirectory,
	compiled: CompiledSchema,
	cwd: string,
	root: string,
	phases: Phases
): Effect.fn.Return<SchemaCheck, CliError, FileSystem.FileSystem | Path.Path> {
	const committed = yield* checkCommitted(schema, directory, cwd)
	const checked = committed.committed
	const stated = () => packFindings(schema, committed.packs, { kind: "stated" })
	const of = (
		findings: ReadonlyArray<CheckFinding>,
		snapshot: SchemaCheck["snapshot"]
	): SchemaCheck => ({
		schema: schema.declared,
		findings: [...committed.findings, ...findings],
		folders: committed.folders,
		snapshot
	})
	switch (checked.kind) {
		case "refused":
			return of(stated(), { kind: "refused" })
		case "read": {
			const recorded = checked.committed
			const read = { kind: "read", fingerprint: recorded.snapshot.fingerprint } as const
			const planned = yield* Effect.result(
				plannedFrom(
					compiled,
					recorded.snapshot,
					[],
					noDeclarations,
					phases,
					checkedPlan(schema, committed.packs)
				)
			)
			if (Result.isFailure(planned)) {
				return of([...stated(), refusedFinding(schema, planned.failure, root)], read)
			}
			const plan = planned.success
			return of(
				[
					...plan.packs,
					...planFindings(schema, recorded, plan),
					...(yield* servedFindings(
						schema,
						compiled,
						plan,
						committed.logins,
						committed.flights,
						cwd,
						root,
						phases
					))
				],
				read
			)
		}
	}
})

/**
 * The migrations directory's entries, as its listing found them (files.ts listMigrations), that are no configured
 * installation's, each a finding of its own: removing an installation is deleting its directory (and uninstalling it),
 * and a schema renamed in code leaves its old directory, whose loss its new name's first draft decided. migrate, drift,
 * roles, uninstall and names read the installations from the directory alone (committed.ts committedInstallations), so
 * this is where the directory is held to the configuration.
 */
const strayInstallations = (
	config: LoadedConfig,
	listing: MigrationsListing,
	cwd: string,
	path: Path.Path
): ReadonlyArray<SchemaCheck> => {
	const configured = new Set<string>(Arr.map(config.schemas, (s) => s.ident))
	return Arr.flatMap(listing, ({ name, path: directory }): ReadonlyArray<SchemaCheck> => {
		if (configured.has(name)) {
			return []
		}
		const stray = {
			declared: name,
			root: name,
			ident: name,
			directory
		}
		return [
			{
				schema: name,
				findings: [
					finding(
						stray,
						"strayInstallation",
						path.relative(cwd, directory),
						refusalText.strayInstallation.problem
					)
				],
				folders: 0,
				snapshot: { kind: "refused" }
			}
		]
	})
}

/**
 * Every configured schema's findings, in configured order, over the migrations directory listed once as the check
 * starts (files.ts listMigrations), each schema compiled first (installations.ts compileSchema): a schema or login that
 * does not compile is the configuration's refusal; then each entry of the migrations directory that is no configured
 * installation's (strayInstallations). Each schema's check is a phase reported to `phases` (`schema`), its compile and
 * its draft phases inside it.
 */
export const check = Effect.fn("check")(function* (
	config: LoadedConfig,
	cwd: string,
	phases: Phases
): Effect.fn.Return<ReadonlyArray<SchemaCheck>, CliError, FileSystem.FileSystem | Path.Path> {
	const path = yield* Path.Path
	const listing = yield* listMigrations(config.migrations)
	const checks = yield* Effect.forEach(config.schemas, (schema) =>
		phasedEffect(
			phases,
			{ name: "schema", of: [schema.declared] },
			Effect.flatMap(
				Effect.suspend(() =>
					Effect.fromResult(phased(phases, { name: "build", of: [] }, () => compileSchema(schema)))
				),
				(compiled) =>
					checkSchema(
						schema,
						schemaDirectory(listing, schema),
						compiled,
						cwd,
						config.directory,
						phases
					)
			)
		)
	)
	return [...checks, ...strayInstallations(config, listing, cwd, path)]
})
