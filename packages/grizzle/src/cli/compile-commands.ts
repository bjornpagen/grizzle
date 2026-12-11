import { Array as Arr, Effect, type FileSystem, Path } from "effect"
import type { CompileCommand } from "#cli/args.ts"
import { check } from "#cli/check.ts"
import { type ConfigFile, readsNothingGenerated, type ResolvedConfig } from "#cli/config.ts"
import { draftKey, grizzleCheckout } from "#cli/draft-inputs.ts"
import { type CliError, findingText } from "#cli/errors.ts"
import type { SchemaCheck } from "#cli/files-check.ts"
import {
	chosenSchemas,
	type DraftMarker,
	generateMigrations,
	type SchemaGenerateReport
} from "#cli/generate.ts"
import { loadedConfig } from "#cli/installations.ts"
import { phasedEffect } from "#cli/phases.ts"
import { refusalText } from "#cli/refusals.ts"
import { exitCodes, type Ran, ran } from "#cli/report.ts"
import type { Phases } from "#compiler/plan/common.ts"
import { metaFileName } from "#compiler/plan/migration.ts"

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
		case "draft-key": {
			yield* Effect.fromResult(chosenSchemas(installed, command))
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
				schemas: yield* Effect.fromResult(chosenSchemas(installed, command)),
				phases
			})
			return ran(
				exitCodes.ok,
				renderWrites(reports, (p) => path.relative(cwd, p)),
				[]
			)
		}
	}
})

/**
 * The line generate prints after the next step where a schema's flights changed: an application calls them only once
 * `grizzle migrate` installs them, a folder drafted or not.
 */
const flightsStep =
	"then: run grizzle migrate before deploying an application that serves these files, which call the new flights"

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
	const flights = Arr.flatMap(reports, (r) => Arr.map(r.flights, relative))
	if (
		written.length === 0 &&
		rederived.length === 0 &&
		served.length === 0 &&
		unserved.length === 0 &&
		flights.length === 0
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
		...unserved,
		...flights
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
					: commitStep(rederived.length > 0, served.length + unserved.length > 0),
		...(flights.length > 0 ? [flightsStep] : [])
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
					`${c.schema}: ok (${c.folders} migration${c.folders === 1 ? "" : "s"}${c.snapshot.kind === "read" ? `, snapshot ${c.snapshot.fingerprint}` : ""})`
				]
	)
