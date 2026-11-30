import { Array as Arr, Effect, type FileSystem, Option, Path } from "effect"
import type { CommandLine } from "#cli/args.ts"
import { check } from "#cli/check.ts"
import { type ConfigFile, readsNothingGenerated, type ResolvedConfig } from "#cli/config.ts"
import { draftKey, grizzleCheckout } from "#cli/draft-inputs.ts"
import type { CliError } from "#cli/errors.ts"
import { findingText, type SchemaCheck } from "#cli/files-check.ts"
import { type DraftMarker, generateMigrations, type SchemaGenerateReport } from "#cli/generate.ts"
import { loadedConfig } from "#cli/installations.ts"
import { phasedEffect } from "#cli/phases.ts"
import { isolationFix, refusalText } from "#cli/refusals.ts"
import { exitCodes, type Ran, ran } from "#cli/report.ts"
import type { Phases } from "#compiler/plan/common.ts"
import {
	type IsolationCondition,
	type IsolationReason,
	metaFileName,
	type ReasonAt,
	reasonsOf,
	type Serializable
} from "#compiler/plan/migration.ts"

/** A command that compiles the configuration's installations: `grizzle draft-key`, `grizzle check` and `grizzle generate`. */
export type CompileCommand = Extract<
	Extract<CommandLine, { readonly kind: "run" }>["command"],
	{ readonly kind: "draftKey" | "check" | "generate" }
>

/**
 * A command that compiles, over the configuration `config` its file `loaded` resolved to: its installations imported
 * first (installations.ts loadedConfig), a phase of their own (`installations`), and the file's closure held again to
 * read nothing generate writes once their modules are among it (config.ts readsNothingGenerated), then the command. The import of this
 * module is the one that loads the compiler (run.ts), so a command that only reads the committed files never does.
 */
export const compileCommand = Effect.fn("compileCommand")(function* (
	command: CompileCommand,
	loaded: ConfigFile,
	config: ResolvedConfig,
	cwd: string,
	node: string,
	phases: Phases
): Effect.fn.Return<Ran, CliError, FileSystem.FileSystem | Path.Path> {
	const path = yield* Path.Path
	const installed = yield* phasedEffect(
		phases,
		{ name: "installations", of: [] },
		loadedConfig(config)
	)
	yield* Effect.fromResult(readsNothingGenerated(loaded, installed, path))
	switch (command.kind) {
		case "draftKey": {
			const key = yield* draftKey({
				request: command,
				config: loaded.file,
				closure: loaded.closure(),
				migrations: installed.migrations,
				grizzle: grizzleCheckout,
				node
			})
			return ran(exitCodes.ok, [key], [])
		}
		case "check": {
			const checks = yield* check(installed, cwd, phases)
			const clean = Arr.filter(checks, (c) => c.findings.length === 0)
			const dirty = Arr.filter(checks, (c) => c.findings.length > 0)
			return ran(
				dirty.length === 0 ? exitCodes.ok : exitCodes.failed,
				renderCheck(clean),
				renderCheck(dirty)
			)
		}
		case "generate": {
			const reports = yield* generateMigrations(installed, {
				mode: command.mode,
				schema: command.schema,
				declared: command.declared,
				phases
			})
			return ran(
				exitCodes.ok,
				renderGenerate(reports, (p) => path.relative(cwd, p)),
				[]
			)
		}
	}
})

/** The line `grizzle generate` prints when no schema changed. */
const noChanges = "no changes"

/**
 * A marker a drafted folder leaves to resolve, as generate prints it: its file and line, its kind, and that kind's fix,
 * so a confirm is never told to fill a placeholder.
 */
export const markerLine = (folder: string, marker: DraftMarker): string =>
	`${folder}/${marker.file}:${marker.line}: ${marker.kind}: ${refusalText[marker.kind].fix}`

/** The next step after a generate that wrote no folder: commit what it wrote, snapshot.json, the served files or both. */
const commitStep = (rederived: boolean, served: boolean): string =>
	`next: commit ${rederived && served ? "snapshot.json, manifest.json and the served files" : rederived ? "snapshot.json and manifest.json" : "the served files"}, then run grizzle check`

/** The count of each condition among `reasons`, each in the order it first stands there: "laws 3, absence 1". */
const countsText = (reasons: ReadonlyArray<IsolationReason>): string => {
	const counts = new Map<IsolationCondition, number>()
	for (const reason of reasons) {
		counts.set(reason.condition, (counts.get(reason.condition) ?? 0) + 1)
	}
	return Arr.join(
		Arr.map([...counts], ([condition, count]) => `${condition} ${count}`),
		", "
	)
}

/** Where a reason places its failure, as generate prints it: the role, a relation, a member's write or a statement. */
const placeText = (at: ReasonAt): string => {
	switch (at.kind) {
		case "role":
			return "the role"
		case "relation":
			return `relation ${at.relation}`
		case "member":
			return `member ${at.member}, relation ${at.relation}`
		case "statement":
			return `member ${at.member}, statement ${at.statement}, relation ${at.relation}`
	}
}

/**
 * The lines under a SERIALIZABLE role, why it runs SERIALIZABLE: each reason of its own, its condition, where, its
 * detail and the condition's fix (isolationFix); or, for the reasons roles that run SERIALIZABLE give it, one line per
 * giver, to fix that role first, with the count of each condition it gives. Each count of the role's line is the count
 * of its condition's lines, or the sum of its givers' counts of it.
 */
const whyLines = (why: Serializable): ReadonlyArray<string> =>
	why.kind === "own"
		? Arr.map(
				why.reasons,
				(r) => `  ${r.condition}, ${placeText(r.at)}: ${r.detail}; ${isolationFix[r.condition]}`
			)
		: Arr.map(
				why.by,
				(g) => `  fix login ${g.login}, role ${g.role} first (${countsText(g.reasons)})`
			)

/**
 * A role's level as generate prints it: read committed; or serializable with the count of each condition it failed,
 * then a line per reason it fails by itself, or per role that gives it one (whyLines).
 */
export const levelLines = (
	role: SchemaGenerateReport["certification"][number]
): ReadonlyArray<string> => {
	const head = `login ${role.login}, role ${role.role}`
	return role.certificate.level === "readCommitted"
		? [`${head}: read committed`]
		: [
				`${head}: serializable (${countsText(reasonsOf(role.certificate.why))})`,
				...whyLines(role.certificate.why)
			]
}

/**
 * A fence as generate prints it: the login, the relation its writes of it lock IN EXCLUSIVE MODE before their snapshot,
 * and why, each role certified read committed whose foreign key checks of it rely on the lock.
 */
const fenceLine = (fence: SchemaGenerateReport["fences"][number]): string =>
	`login ${fence.login} fences ${fence.relation}: its writes of it lock it in exclusive mode before their snapshot, for the read committed foreign key checks of ${Arr.join(
		Arr.map(fence.for, (r) => `login ${r.login}, role ${r.role}`),
		"; "
	)}`

/**
 * The level of every role of every schema's logins, with why each SERIALIZABLE one is (levelLines), each fence its
 * login takes for them (fenceLine), then what generate wrote (renderWrites).
 */
const renderGenerate = (
	reports: ReadonlyArray<SchemaGenerateReport>,
	relative: (path: string) => string
): ReadonlyArray<string> => [
	...Arr.flatMap(reports, (r) => Arr.flatMap(r.certification, levelLines)),
	...Arr.flatMap(reports, (r) => Arr.map(r.fences, fenceLine)),
	...renderWrites(reports, relative)
]

/**
 * Each written file, relative to `cwd`, each served file written and each removed; then each marker to resolve and each
 * loss to decide, with what to do; then the next step.
 */
const renderWrites = (
	reports: ReadonlyArray<SchemaGenerateReport>,
	relative: (path: string) => string
): ReadonlyArray<string> => {
	const rederived = Arr.flatMap(reports, (r) => (r.kind === "rederived" ? [r] : []))
	const written = Arr.flatMap(reports, (r) =>
		r.kind === "custom" || r.kind === "drafted" ? [r] : []
	)
	const served = Arr.flatMap(reports, (r) => Arr.map(r.served, relative))
	const unserved = Arr.flatMap(reports, (r) => Arr.map(r.unserved, (p) => `removed ${relative(p)}`))
	if (
		written.length === 0 &&
		rederived.length === 0 &&
		served.length === 0 &&
		unserved.length === 0
	) {
		return [noChanges]
	}
	const folderOf = (r: (typeof written)[number]) => relative(r.path)
	const files = [
		...Arr.flatMap(written, (r) => [
			...Arr.map([...r.folder.files, metaFileName], (f) => `${folderOf(r)}/${f}`),
			...(r.kind === "drafted" ? Arr.map(r.snapshotPaths, relative) : [])
		]),
		...Arr.flatMap(rederived, (r) => Arr.map(r.snapshotPaths, relative)),
		...served,
		...unserved
	]
	const markers = Arr.flatMap(written, (r) =>
		Arr.map(r.folder.markers, (m) => markerLine(folderOf(r), m))
	)
	const losses = Arr.flatMap(written, (r) =>
		Arr.map(
			r.folder.losses,
			(l) => `${folderOf(r)}/${l.file}: data loss: ${l.loses}: ${refusalText.unresolvedLoss.fix}`
		)
	)
	const locks = Arr.flatMap(written, (r) =>
		Arr.isReadonlyArrayNonEmpty(r.folder.locks) ? [locksLine(folderOf(r), r.folder.locks)] : []
	)
	const custom = Arr.some(written, (r) => r.kind === "custom")
	return [
		...files,
		...locks,
		...markers,
		...losses,
		markers.length + losses.length > 0
			? "next: resolve the markers, then run grizzle check"
			: custom
				? "next: write the SQL files, then run grizzle check"
				: written.length > 0
					? "next: review the SQL, then run grizzle check"
					: commitStep(rederived.length > 0, served.length + unserved.length > 0)
	]
}

/**
 * The locks a drafted folder's files state, as generate prints them: each file's, and the largest, which the server's
 * lock table must hold beside every other session's while it runs (`grizzle migrate` refuses an apply it cannot hold).
 */
const locksLine = (
	folder: string,
	locks: Arr.NonEmptyReadonlyArray<{ readonly file: string; readonly locks: number }>
): string => {
	const largest = Arr.reduce(locks, locks[0], (most, f) => (f.locks > most.locks ? f : most))
	return `${folder}: locks ${Arr.join(
		Arr.map(locks, (f) => `${f.file} ${f.locks}`),
		", "
	)}; the server's lock table must hold ${largest.locks} for ${largest.file}'s transaction`
}

/** Every finding, one per line with its fix; a clean schema says so. */
const renderCheck = (checks: ReadonlyArray<SchemaCheck>): ReadonlyArray<string> =>
	Arr.flatMap(checks, (c) =>
		c.findings.length > 0
			? Arr.map(c.findings, findingText)
			: [
					`${c.schema}: ok (${c.folders} migration${c.folders === 1 ? "" : "s"}${Option.isNone(c.snapshot) ? "" : `, snapshot ${c.snapshot.value.fingerprint}`})`
				]
	)
