/**
 * `grizzle migrate new` and `grizzle plan`: each installation's committed history and its current description, sent to
 * the engine in one request with the declared authorization. migrate new writes each changed installation's next
 * folder, `migrations/<key>/<n>_<name>/`, including its snapshot and any interface, by a single rename. It never rewrites a folder.
 * plan asks the engine for the decision that draft is made under and writes nothing: one verdict per installation,
 * or the refusals `migrate new` would answer for the same configuration and arguments.
 */

import {
	type Answer,
	type Change,
	type DataStep,
	jsonString,
	type NonEmpty,
	readCanonical,
	type RetireDeclaration,
	requestLine,
	type Verdict
} from "@bjornpagen/grizzle-text/protocol"
import {
	Array as Arr,
	Console,
	Effect,
	FileSystem,
	Option,
	Path,
	Predicate,
	String as Str
} from "effect"
import type { ChildProcessSpawner } from "effect/process"
import { verifyOnlineFolderResumable } from "#cli/apply.ts"
import { argumentAt, type Declared } from "#cli/command.ts"
import { isOwnedSegment } from "#cli/config.ts"
import { type Engine, exchange } from "#cli/engine.ts"
import {
	ArgumentsMalformed,
	Breaking,
	type CliError,
	cliError,
	ConfigMalformed,
	FolderExists
} from "#cli/errors.ts"
import {
	fileFault,
	installedOf,
	type Installation,
	installationsOf,
	internal,
	readSnapshotAt,
	refusedLines
} from "#cli/installations.ts"
import type { Project } from "#cli/project.ts"
import { loadStep, type StepArgument } from "#cli/step.ts"

type Services = FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner

/** Fails with what an answer other than the one asked for means: the author's refusals, or the engine's fault. */
const otherAnswer = (
	project: Project,
	installations: NonEmpty<Installation>,
	declared: Declared,
	answer: Answer,
	asked: string
): Effect.Effect<never, CliError> => {
	switch (answer.kind) {
		case "refused":
			return refusedLines(project, installations, argumentAt(declared), answer.refusals)
		case "ice":
			return Effect.fail(internal(`internal compiler error: ${answer.message}`))
		case "unreadable":
			return Effect.fail(
				internal(
					`the engine could not read the request (${answer.code} at ${answer.path}): ${answer.message}`
				)
			)
		case "generated":
		case "migrations":
		case "plans":
			return Effect.fail(internal(`the engine answered a ${asked} request with ${answer.kind}`))
	}
}

/** That an answer names exactly the request's installations, in its order. */
const sameRoots = (
	installations: NonEmpty<Installation>,
	answered: ReadonlyArray<{ readonly root: string }>
): boolean =>
	answered.length === installations.length &&
	Arr.every(answered, (m, i) => m.root === installations[i]?.root)

/** Each draft names the successor of its own installation. */
export const nextFolder = (i: Installation, name: string) => `${i.folders.length + 1}_${name}`

/**
 * Accepted-contract count at which `grizzle migrate new` and `grizzle plan` emit an open-window advisory on standard
 * error: 1 accepted contract is a closed window (`alone`), 2 is a normal single-predecessor overlap (`adjacent`), and
 * 3 or more means multiple prior generations stay open and accumulate retained functions and indexes until `--contract`
 * retires them.
 *
 * @limitKind provisional
 * @owner grizzle's migration drafter CLI (packages/cli/src/migrate.ts)
 * @unit accepted contracts
 * @scope one installation's drafted or committed head snapshot in `migrateNew` and `plan`
 * @guards without an operator advisory when an expand-only window grows past a single adjacent overlap, retained
 *   generations accumulate obsolete functions and non-subsumed indexes across releases
 * @measure audit multi-release rollouts at thresholds 2, 3, and 4 accepted contracts and keep the lowest threshold
 *   that flags forgotten open windows without warning on standard two-generation rolling deploys
 * @origin expand-only open-window diagnostics (2026-12-23)
 * @recorded 2026-12-23
 */
export const openWindowAdvisoryThreshold = 3

/** Result of evaluating an installation's open compatibility window depth against a threshold. */
export type WindowAdvisory =
	| { readonly kind: "withinLimit" }
	| { readonly kind: "advisory"; readonly accepted: number; readonly message: string }

/** Counts the accepted contracts carried by a parsed snapshot object (`0` when absent or non-array). */
export const acceptedContractCount = (snapshot: unknown): number => {
	if (!Predicate.isObject(snapshot) || !Predicate.hasProperty(snapshot, "accepted")) {
		return 0
	}
	const { accepted } = snapshot
	return Arr.isArray(accepted) ? accepted.length : 0
}

/**
 * Formats a single-line operator advisory when an installation's open compatibility window retains at least
 * `threshold` accepted contracts, suggesting `grizzle migrate new <config> <name> --contract` once older deployments
 * have drained.
 */
export const openWindowAdvisory = (
	root: string,
	configFile: string,
	acceptedContracts: number,
	threshold: number
): WindowAdvisory =>
	acceptedContracts >= threshold
		? {
				kind: "advisory",
				accepted: acceptedContracts,
				message: `advisory (${root}): open compatibility window retains ${String(acceptedContracts)} accepted contracts (${String(acceptedContracts - 1)} prior generations); once older deployments have drained, run \`grizzle migrate new ${configFile} <name> --contract\` to close the window and drop retired objects`
			}
		: { kind: "withinLimit" }

/** Check each folder before publishing any of them. */
export const verifyFolder = (
	project: Project,
	root: string,
	folder: string,
	ordinal: number,
	change: Extract<Change, { readonly kind: "folder" }>
): Effect.Effect<void, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		if (!Arr.every(change.files, (f) => isOwnedSegment(f.path) && Str.endsWith(".sql")(f.path))) {
			return yield* internal(
				`the engine answered a folder file of ${root} that is no plain SQL file name`
			)
		}
		const target = `migrations/${root}/${folder}`
		const snapshot = readSnapshotAt(change.snapshot, root, ordinal)
		if (snapshot.kind !== "read") {
			return yield* internal(`${target}/snapshot.json: ${snapshot.detail}`)
		}
		yield* verifyOnlineFolderResumable(
			target,
			Arr.map(change.files, (f) => ({ file: f.path, text: f.text }))
		)
		const exists = yield* fs
			.exists(path.join(project.root, target))
			.pipe(Effect.mapError(fileFault(target)))
		if (exists) {
			return yield* cliError(new FolderExists({ folder: target }))
		}
	})

/** One rename publishes the SQL, snapshot and exported interface together, including a change without SQL. */
export const commit = (
	project: Project,
	root: string,
	folder: string,
	change: Extract<Change, { readonly kind: "folder" }>
): Effect.Effect<void, CliError, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const dir = path.join(project.root, "migrations", root)
		yield* fs.makeDirectory(dir, { recursive: true }).pipe(Effect.mapError(fileFault(dir)))
		const folderIn = yield* fs
			.makeTempDirectoryScoped({ directory: dir, prefix: ".grizzle-" })
			.pipe(Effect.mapError(fileFault(dir)))
		for (const f of change.files) {
			yield* fs
				.writeFileString(path.join(folderIn, f.path), f.text)
				.pipe(Effect.mapError(fileFault(f.path)))
		}
		yield* fs
			.writeFileString(path.join(folderIn, "snapshot.json"), change.snapshot)
			.pipe(Effect.mapError(fileFault(folderIn)))
		if (change.interface.kind === "exports") {
			yield* fs
				.writeFileString(path.join(folderIn, "interface.json"), change.interface.record)
				.pipe(Effect.mapError(fileFault(folderIn)))
		}
		yield* fs
			.rename(folderIn, path.join(dir, folder))
			.pipe(Effect.mapError(fileFault(`migrations/${root}/${folder}`)))
	}).pipe(Effect.scoped)

/**
 * The configuration's `retirements` checked against the project: an entry naming no installation of it is refused
 * (GZ0902), so a stale or misspelt root is never silently ignored.
 */
const strayRetirement = (
	project: Project,
	installations: ReadonlyArray<{ readonly root: string }>
): Effect.Effect<void, CliError> => {
	const stray = Arr.findFirst(
		project.retirements,
		(r) => !Arr.some(installations, (i) => i.root === r.root)
	)
	return stray._tag === "Some"
		? cliError(
				new ConfigMalformed({
					file: project.configFile,
					fault: {
						kind: "malformedSetting",
						setting: "retirements",
						detail: `${jsonString(stray.value.root)} is no installation of this project`
					}
				})
			)
		: Effect.void
}

/**
 * The retirement the configuration declares for the installation at `root`: the committed generation its entry names,
 * or none where no entry names it. With none, an advance whose write functions cannot serve beside the committed ones
 * is refused GZ1016; a declaration the engine has no use for, GZ1017 or GZ1018.
 */
const retirementOf = (project: Project, root: string): RetireDeclaration => {
	const declared = Arr.findFirst(project.retirements, (r) => r.root === root)
	return declared._tag === "Some"
		? { kind: "predecessor", ordinal: declared.value.ordinal }
		: { kind: "none" }
}

/** Validates every `--step` root against the project's installations and loads each step module in argument order. */
const loadSteps = (
	project: Project,
	installations: ReadonlyArray<{ readonly root: string }>,
	steps: ReadonlyArray<StepArgument>
): Effect.Effect<
	ReadonlyArray<{ readonly root: string; readonly step: DataStep }>,
	CliError,
	FileSystem.FileSystem | Path.Path
> =>
	Effect.gen(function* () {
		const stray = Arr.findFirst(steps, (s) => !Arr.some(installations, (i) => i.root === s.root))
		if (stray._tag === "Some") {
			return yield* cliError(
				new ArgumentsMalformed({
					detail: `--step ${stray.value.root}=${stray.value.module}: ${jsonString(stray.value.root)} is no installation of this project`
				})
			)
		}
		return yield* Effect.forEach(steps, (s) =>
			Effect.map(loadStep(project.root, s.module), (step) => ({ root: s.root, step }))
		)
	})

/** `grizzle migrate new`: drafts each changed installation's next folder; an unchanged one writes nothing. */
export const migrateNew = (
	project: Project,
	engine: Engine,
	name: string,
	declared: Declared,
	steps: ReadonlyArray<StepArgument>
): Effect.Effect<void, CliError, Services> =>
	Effect.gen(function* () {
		const installations = yield* installationsOf(project)
		const installed = yield* installedOf(
			declared.authorization.contract ? { ...project, retirements: [] } : project,
			installations
		)
		yield* strayRetirement(project, installations)
		const loaded = yield* loadSteps(project, installations, steps)
		const drafted = Arr.map(Arr.zip(installations, installed), ([i, inst]) => ({
			installed: inst,
			ordinal: i.folders.length,
			folder: nextFolder(i, name),
			retirePredecessor: retirementOf(project, i.root),
			steps: Arr.map(
				Arr.filter(loaded, (l) => l.root === i.root),
				(l) => l.step
			)
		}))
		const request = requestLine({
			kind: "migrateNew",
			installations: drafted,
			authorization: declared.authorization
		})
		const answer = yield* exchange(engine, request)
		if (answer.kind !== "migrations") {
			return yield* otherAnswer(project, installations, declared, answer, "migrateNew")
		}
		if (!sameRoots(installations, answer.migrations)) {
			return yield* internal("the engine's migrations name other installations than the request's")
		}
		const changed: Array<{
			readonly root: string
			readonly folder: string
			readonly change: Extract<Change, { readonly kind: "folder" }>
		}> = []
		for (const [m, d] of Arr.zip(answer.migrations, drafted)) {
			if (m.change.kind === "unchanged") {
				continue
			}
			yield* verifyFolder(project, m.root, d.folder, d.ordinal, m.change)
			changed.push({
				root: m.root,
				folder: d.folder,
				change: m.change
			})
		}
		for (const c of changed) {
			yield* commit(project, c.root, c.folder, c.change)
			yield* Console.log(`migrations/${c.root}/${c.folder}`)
			const parsed = readCanonical(c.change.snapshot)
			const acceptedContracts = parsed.kind === "read" ? acceptedContractCount(parsed.value) : 0
			const advisory = openWindowAdvisory(
				c.root,
				project.configFile,
				acceptedContracts,
				openWindowAdvisoryThreshold
			)
			if (advisory.kind === "advisory") {
				yield* Console.error(advisory.message)
			}
		}
	})

/** One installation's verdict as `grizzle plan` prints it. */
const verdictLine = (root: string, verdict: Verdict): string => {
	switch (verdict.kind) {
		case "first":
			return `${root} first generation`
		case "beside":
			return `${root} serves beside generation ${String(verdict.committed)}`
		case "retiring":
			return `${root} retires generation ${String(verdict.committed)}: ${Arr.join(
				Arr.map(verdict.conflicts, (c) => c.message),
				"; "
			)}`
	}
}

/**
 * `grizzle plan`: what `grizzle migrate new` would decide for the same configuration and arguments, without drafting:
 * one line per installation (its Verdict), or the refusals `migrate new` would print, each retirement the
 * configuration lacks or has no use for among them (GZ1016, GZ1017, GZ1018). Breaking when an installation's committed
 * generation retires: its bindings drain before the drafted folder serves.
 */
export const plan = (
	project: Project,
	engine: Engine,
	declared: Declared,
	steps: ReadonlyArray<StepArgument>
): Effect.Effect<void, CliError, Services> =>
	Effect.gen(function* () {
		const installations = yield* installationsOf(project)
		const planned = yield* installedOf(
			declared.authorization.contract ? { ...project, retirements: [] } : project,
			installations
		)
		yield* strayRetirement(project, installations)
		const loaded = yield* loadSteps(project, installations, steps)
		const request = requestLine({
			kind: "plan",
			installations: Arr.map(Arr.zip(installations, planned), ([i, p]) => ({
				installed: p,
				retirePredecessor: retirementOf(project, i.root),
				steps: Arr.map(
					Arr.filter(loaded, (l) => l.root === i.root),
					(l) => l.step
				)
			})),
			authorization: declared.authorization
		})
		const answer = yield* exchange(engine, request)
		if (answer.kind !== "plans") {
			return yield* otherAnswer(project, installations, declared, answer, "plan")
		}
		if (!sameRoots(installations, answer.plans)) {
			return yield* internal("the engine's plans name other installations than the request's")
		}
		yield* Console.log(
			Arr.join(
				Arr.map(answer.plans, (p) => verdictLine(p.root, p.verdict)),
				"\n"
			)
		)
		if (!declared.authorization.contract) {
			for (const i of installations) {
				const head = Arr.last(i.folders)
				if (Option.isSome(head)) {
					const advisory = openWindowAdvisory(
						i.root,
						project.configFile,
						acceptedContractCount(head.value.value),
						openWindowAdvisoryThreshold
					)
					if (advisory.kind === "advisory") {
						yield* Console.error(advisory.message)
					}
				}
			}
		}
		const [b, ...more] = Arr.filter(answer.plans, (p) => p.verdict.kind === "retiring")
		if (b !== undefined) {
			return yield* cliError(new Breaking({ roots: [b.root, ...Arr.map(more, (p) => p.root)] }))
		}
	})
