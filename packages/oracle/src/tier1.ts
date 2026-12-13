import { Array as Arr, Effect, String as Str } from "effect"
import { compareTrees, filesOf, identical, type TreeDiff } from "#oracle/compare.ts"
import { hardened, isolated, quoted, run, shell } from "#oracle/process.ts"
import type { Side, StagedConfig } from "#oracle/stage.ts"

/**
 * A `grizzle` command's verdict as tier 1 compares it: its exit status, its stdout and its stderr, each output's mentions
 * of the side's stage written `<stage>`.
 */
export interface Command {
	readonly status: number
	readonly stdout: string
	readonly stderr: string
}

/**
 * What a configuration's committed migration history gave: none committed, or `grizzle check` over it and a
 * `grizzle generate` drafted on top of it (whose migrations directory is kept under `history/`).
 */
type History =
	| { readonly kind: "none" }
	| { readonly kind: "committed"; readonly check: Command; readonly generate: Command }

/**
 * One configuration compiled by one side: its history's verdicts, the fresh draft's (its migrations directory kept
 * under `fresh/`), and how many files the fresh draft wrote.
 */
interface ConfigRun {
	readonly label: string
	readonly out: string
	readonly history: History
	readonly fresh: Command
	readonly freshFiles: number
}

/** Copies the configuration's migrations directory, whole, to `to`, where it holds one. */
const keepMigrations = (
	config: StagedConfig,
	to: string
): string => `rm -rf ${quoted(to)} && mkdir -p ${quoted(to)}
if [ -d ${quoted(config.migrations)} ]; then cp -a ${quoted(config.migrations)}/. ${quoted(to)}/; fi`

/** Removes the configuration's migrations directory, so its next draft is a fresh install's. */
export const dropMigrations = (config: StagedConfig): string =>
	`rm -rf ${quoted(config.migrations)}`

/**
 * Runs one `grizzle` command of the side in the configuration's directory, in an environment of its own (isolated:
 * nothing a command caches or leaves is shared between the sides or the steps), its outputs' mentions of the side's
 * stage written `<stage>`.
 */
const grizzle = Effect.fn("grizzle")(function* (
	config: StagedConfig,
	stage: string,
	env: string,
	args: ReadonlyArray<string>
) {
	const vars = yield* isolated(env)
	const ran = yield* run("node", [...hardened, config.bin, ...args], { cwd: config.dir, env: vars })
	const command: Command = {
		status: ran.status,
		stdout: Str.replaceAll(stage, "<stage>")(ran.stdout),
		stderr: Str.replaceAll(stage, "<stage>")(ran.stderr)
	}
	return command
})

/**
 * One configuration compiled by a side: where it commits a migration history, `grizzle check` over it and a draft on
 * top of it; then, its migrations directory removed, a fresh draft named `oracle`. Each draft's migrations directory is
 * kept under the run's `out/<label>/`; the committed one under `committed/`.
 */
export const compileConfig = Effect.fn("compileConfig")(function* (
	runDir: string,
	side: Side,
	config: StagedConfig
) {
	const stage = `${runDir}/${side.role}`
	const out = `${stage}/out/${config.label}`
	const place = { cwd: config.dir, env: {} }
	yield* shell(`keep ${config.label}'s history`, keepMigrations(config, `${out}/committed`), place)
	const committed = (yield* filesOf(`${out}/committed`)).length > 0
	let history: History = { kind: "none" }
	if (committed) {
		const check = yield* grizzle(config, stage, `${out}/env-check`, ["check", config.file])
		const generate = yield* grizzle(config, stage, `${out}/env-history`, [
			"generate",
			config.file,
			"--name",
			"oracle"
		])
		yield* shell(
			`keep ${config.label}'s draft over its history`,
			keepMigrations(config, `${out}/history`),
			place
		)
		history = { kind: "committed", check, generate }
	}
	yield* shell(`remove ${config.label}'s migrations`, dropMigrations(config), place)
	const fresh = yield* grizzle(config, stage, `${out}/env-fresh`, [
		"generate",
		config.file,
		"--name",
		"oracle"
	])
	yield* shell(`keep ${config.label}'s fresh draft`, keepMigrations(config, `${out}/fresh`), place)
	const freshFiles = (yield* filesOf(`${out}/fresh`)).length
	const ran: ConfigRun = { label: config.label, out, history, fresh, freshFiles }
	return ran
})

/** Where two commands' verdicts differ: their statuses, their stdouts, their stderrs. */
interface CommandDiff {
	readonly status: boolean
	readonly stdout: boolean
	readonly stderr: boolean
}

const commandDiff = (a: Command, b: Command): CommandDiff => ({
	status: a.status !== b.status,
	stdout: a.stdout !== b.stdout,
	stderr: a.stderr !== b.stderr
})

const sameCommand = (diff: CommandDiff): boolean => !diff.status && !diff.stdout && !diff.stderr

/** One configuration's tier-1 verdict: each command's and each kept output's difference between the sides. */
export type ConfigVerdict =
	| {
			readonly kind: "compared"
			readonly label: string
			/** Each command either side ran that exited other than 0, which fails the configuration whatever the other did. */
			readonly failed: ReadonlyArray<string>
			readonly fresh: { readonly command: CommandDiff; readonly tree: TreeDiff }
			readonly history:
				| { readonly kind: "none" }
				| {
						readonly kind: "committed"
						readonly check: CommandDiff
						readonly generate: CommandDiff
						readonly tree: TreeDiff
				  }
				| { readonly kind: "oneSided" }
	  }
	| { readonly kind: "oneSided"; readonly label: string; readonly side: Side["role"] }

/** Whether a configuration's verdict holds every output identical. */
export const passes = (verdict: ConfigVerdict): boolean => {
	if (verdict.kind === "oneSided" || verdict.failed.length > 0) {
		return false
	}
	const fresh = sameCommand(verdict.fresh.command) && identical(verdict.fresh.tree)
	switch (verdict.history.kind) {
		case "none":
			return fresh
		case "oneSided":
			return false
		case "committed":
			return (
				fresh &&
				sameCommand(verdict.history.check) &&
				sameCommand(verdict.history.generate) &&
				identical(verdict.history.tree)
			)
	}
}

/** Each command of a side's run that exited other than 0, named. */
const failedOf = (role: Side["role"], ran: ConfigRun): ReadonlyArray<string> => {
	const named = (what: string, command: Command): ReadonlyArray<string> =>
		command.status === 0 ? [] : [`the ${role}'s ${what} exited ${String(command.status)}`]
	const history = ran.history
	return [
		...named("fresh generate", ran.fresh),
		...(ran.fresh.status === 0 && ran.freshFiles === 0
			? [`the ${role}'s fresh generate wrote no file`]
			: []),
		...(history.kind === "committed"
			? [...named("check", history.check), ...named("generate over its history", history.generate)]
			: [])
	]
}

/** Compares the two sides' runs of every configuration, matched by label. */
export const compareRuns = Effect.fn("compareRuns")(function* (
	reference: ReadonlyArray<ConfigRun>,
	candidate: ReadonlyArray<ConfigRun>
) {
	const verdicts: Array<ConfigVerdict> = []
	for (const r of reference) {
		const c = Arr.findFirst(candidate, (other) => other.label === r.label)
		if (c._tag === "None") {
			verdicts.push({ kind: "oneSided", label: r.label, side: "reference" })
			continue
		}
		const freshTree = yield* compareTrees(`${r.out}/fresh`, `${c.value.out}/fresh`)
		const fresh = { command: commandDiff(r.fresh, c.value.fresh), tree: freshTree }
		const rh = r.history
		const ch = c.value.history
		if (rh.kind === "committed" && ch.kind === "committed") {
			const tree = yield* compareTrees(`${r.out}/history`, `${c.value.out}/history`)
			verdicts.push({
				kind: "compared",
				label: r.label,
				failed: [...failedOf("reference", r), ...failedOf("candidate", c.value)],
				fresh,
				history: {
					kind: "committed",
					check: commandDiff(rh.check, ch.check),
					generate: commandDiff(rh.generate, ch.generate),
					tree
				}
			})
		} else {
			verdicts.push({
				kind: "compared",
				label: r.label,
				failed: [...failedOf("reference", r), ...failedOf("candidate", c.value)],
				fresh,
				history: rh.kind === ch.kind ? { kind: "none" } : { kind: "oneSided" }
			})
		}
	}
	for (const c of candidate) {
		if (!Arr.some(reference, (other) => other.label === c.label)) {
			verdicts.push({ kind: "oneSided", label: c.label, side: "candidate" })
		}
	}
	return verdicts
})
