import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Option,
	Order,
	Path,
	type PlatformError,
	Record as Rec,
	Result
} from "effect"
import { matchesFile, readText } from "#adapter/boundary/files.ts"
import type { ServedEntry } from "#adapter/served/compile.ts"
import { type CliError, cliError, MigrationsUnread, TreeUnread } from "#cli/errors.ts"
import {
	type CheckFinding,
	checkCommitted,
	finding,
	packFindings,
	type PlainKind,
	type SchemaCheck
} from "#cli/files-check.ts"
import { type LoginFileKind, loginFileKinds, loginFiles, visibleEntries } from "#cli/files.ts"
import { eachServedFile, keptSchemaDraft, loginText } from "#cli/generate.ts"
import {
	type CompiledSchema,
	type ConfiguredSchema,
	compileSchema,
	type LoadedConfig
} from "#cli/installations.ts"
import { phasedEffect } from "#cli/phases.ts"
import { refusalText } from "#cli/refusals.ts"
import { type Phases, phased } from "#compiler/plan/common.ts"
import {
	accessDrift,
	accessDriftText,
	namedSpelling,
	noDeclarations,
	servedDifference,
	servedPartingText
} from "#compiler/plan/migration.ts"
import { derivedHolds, recordHolds } from "#compiler/plan/serve.ts"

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
			Effect.map(readText(path), (committed) =>
				Option.some(servedPartingText(servedDifference(expected, committed)))
			)
	},
	module: {
		missing: "moduleMissing",
		stale: "moduleStale",
		extra: "moduleExtra",
		parting: () => Effect.succeed(Option.none<string>())
	},
	declaration: {
		missing: "declarationMissing",
		stale: "declarationStale",
		extra: "declarationExtra",
		parting: () => Effect.succeed(Option.none<string>())
	},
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
 * part from it, and one for a login with none. A file that cannot be read is a stray entry, as a directory that cannot
 * be read is (checkCommitted).
 */
const loginFinding = (
	schema: ConfiguredSchema,
	kind: LoginFileKind,
	entry: ServedEntry,
	committed: ReadonlyMap<string, string>,
	where: (login: string) => string
): Effect.Effect<ReadonlyArray<CheckFinding>, never, FileSystem.FileSystem> => {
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
		Effect.succeed([
			finding(
				schema,
				"strayEntry",
				where(entry.login),
				cliError(new TreeUnread({ schema: schema.declared, directory: path, cause })).reason.message
			)
		])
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
 * One compiled schema's findings: its committed files' (checkCommitted), then the draft of its change from the committed
 * snapshot (generate.ts draftSchema): each literal pack held to the drafted installation, a roster reordered, a schema
 * or access plan the compiler refuses, each workload program whose access moved, and an ungenerated change, against the
 * committed snapshot; then every login's workload compiled under the snapshot the draft lays out, as generate compiles
 * it (generate.ts eachServedFile), a login it refuses, and the committed served files held to it, each login's as it
 * is compiled (loginFinding), then the files of logins the configuration does not list (extraFindings).
 */
const checkSchema = Effect.fn("checkSchema")(function* (
	schema: ConfiguredSchema,
	compiled: CompiledSchema,
	cwd: string,
	phases: Phases
): Effect.fn.Return<SchemaCheck, never, FileSystem.FileSystem | Path.Path> {
	const committed = yield* checkCommitted(schema, cwd)
	const snapshot = Option.map(committed.committed, (c) => c.snapshot)
	const draft = Option.isSome(snapshot)
		? yield* Effect.result(keptSchemaDraft(compiled, snapshot.value, [], noDeclarations, phases))
		: undefined
	const installation =
		draft !== undefined && Result.isSuccess(draft) ? draft.success.installation : undefined
	const findings: Array<CheckFinding> = [
		...committed.findings,
		...packFindings(schema, committed.packs, installation)
	]
	const at = (kind: PlainKind, where: string, problem: string) =>
		findings.push(finding(schema, kind, where, problem))

	if (Option.isSome(snapshot) && draft !== undefined) {
		const committedWorkload = snapshot.value.workload
		if (Result.isFailure(draft)) {
			const reason = draft.failure.reason
			if (reason._tag === "RosterReordered") {
				at(
					"rosterReordered",
					schema.declared,
					`${reason.message}: ${refusalText.rosterReordered.problem}`
				)
			} else if (reason._tag === "DraftRefused" && reason.error.reason._tag === "UndeclaredDrop") {
				at(
					"undeclaredDrop",
					schema.declared,
					`${namedSpelling(reason.error.reason.dropped)}: ${refusalText.undeclaredDrop.problem}`
				)
			} else {
				at("compile", schema.declared, `${refusalText.compile.problem}: ${reason.message}`)
			}
		} else {
			const current = draft.success.snapshot.workload
			const logins: ReadonlyArray<string> = Arr.sort(
				Arr.dedupe([...Rec.keys(committedWorkload), ...Rec.keys(current)]),
				Order.String
			)
			const drifts = Arr.flatMap(logins, (login: string) => {
				const programs = Option.getOrElse(Rec.get(current, login), () => ({}))
				return Arr.map(accessDrift(committedWorkload, login, programs), (d) =>
					accessDriftText(login, d)
				)
			})
			for (const drift of drifts) {
				at("workloadAccess", schema.declared, `${drift}: ${refusalText.workloadAccess.problem}`)
			}
			if (drifts.length === 0 && draft.success.change === "schema") {
				at("ungenerated", schema.declared, refusalText.ungenerated.problem)
			}
			const recorded = committed.committed
			if (
				draft.success.change === "none" &&
				Option.isSome(recorded) &&
				recorded.value.kind === "files" &&
				!derivedHolds(recorded.value.derived, draft.success.derived)
			) {
				at("derivedFacts", schema.declared, refusalText.derivedFacts.problem)
			}
			if (
				draft.success.change === "none" &&
				Option.isSome(recorded) &&
				recorded.value.kind === "files" &&
				!recordHolds(recorded.value.snapshot, draft.success.snapshot)
			) {
				at("manifestRecord", schema.declared, refusalText.manifestRecord.problem)
			}
			const paths = yield* Path.Path
			const where = (kind: LoginFileKind) => (login: string) =>
				paths.relative(cwd, Arr.join([schema.directory, loginFiles[kind].path(login)], "/"))
			const served = yield* Effect.result(
				eachServedFile(compiled, draft.success, draft.success.served, phases, (entry) => {
					const of = (kind: LoginFileKind) =>
						loginFinding(schema, kind, entry, committed.logins[kind], where(kind))
					return Effect.map(
						Effect.all({
							served: of("served"),
							module: of("module"),
							declaration: of("declaration"),
							openapi: of("openapi")
						}),
						(found) => ({
							login: entry.login,
							found
						})
					)
				})
			)
			if (Result.isFailure(served)) {
				at(
					"compile",
					schema.declared,
					`${refusalText.compile.problem}: ${served.failure.reason.message}`
				)
			} else {
				const listed = new Set(Arr.map(served.success, (s) => s.login))
				for (const kind of loginFileKinds) {
					for (const login of served.success) {
						for (const f of login.found[kind]) {
							findings.push(f)
						}
					}
					for (const f of extraFindings(
						schema,
						kind,
						listed,
						committed.logins[kind],
						where(kind)
					)) {
						findings.push(f)
					}
				}
			}
		}
	}
	return {
		schema: schema.declared,
		findings,
		folders: committed.folders,
		snapshot
	}
})

/**
 * The migrations directory's entries that are no configured installation's, each a finding of its own: removing an
 * installation is deleting its directory (and uninstalling it), and a schema renamed in code leaves its old directory,
 * whose loss its new name's first draft decided. migrate, drift, roles, uninstall and names read the installations
 * from the directory alone (committed.ts committedInstallations), so this is where the directory is held to the
 * configuration.
 */
const strayInstallations = Effect.fn("strayInstallations")(function* (
	config: LoadedConfig,
	cwd: string
): Effect.fn.Return<ReadonlyArray<SchemaCheck>, CliError, FileSystem.FileSystem | Path.Path> {
	const fs = yield* FileSystem.FileSystem
	const path = yield* Path.Path
	const unread = (cause: Error) =>
		cliError(new MigrationsUnread({ directory: config.migrations, cause }))
	if (!(yield* Effect.mapError(fs.exists(config.migrations), unread))) {
		return []
	}
	const configured = new Set(Arr.map(config.schemas, (s) => s.ident))
	const entries = yield* Effect.mapError(visibleEntries(fs, config.migrations), unread)
	return Arr.flatMap(entries, (name): ReadonlyArray<SchemaCheck> => {
		if (configured.has(name)) {
			return []
		}
		const directory = path.join(config.migrations, name)
		const stray = { declared: name, root: name, ident: name, directory }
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
				snapshot: Option.none()
			}
		]
	})
})

/**
 * Every configured schema's findings, in configured order, each schema compiled first (installations.ts
 * compileSchema): a schema or login that does not compile is the configuration's refusal; then each directory of the
 * migrations directory that is no configured installation's (strayInstallations). Each schema's check is a phase
 * reported to `phases` (`schema`), its compile and its draft phases inside it.
 */
export const check = (
	config: LoadedConfig,
	cwd: string,
	phases: Phases
): Effect.Effect<ReadonlyArray<SchemaCheck>, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.zipWith(
		Effect.forEach(config.schemas, (schema) =>
			phasedEffect(
				phases,
				{ name: "schema", of: [schema.declared] },
				Effect.flatMap(
					Effect.suspend(() =>
						Effect.fromResult(
							phased(phases, { name: "build", of: [] }, () => compileSchema(schema))
						)
					),
					(compiled) => checkSchema(schema, compiled, cwd, phases)
				)
			)
		),
		strayInstallations(config, cwd),
		(checks, strays) => [...checks, ...strays]
	)
