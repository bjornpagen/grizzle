import { Array as Arr, Effect } from "effect"
import { type Command, grizzleAsk } from "#oracle/commands.ts"
import { compareDirectories, filesOf, type DirectoryDiff } from "#oracle/compare.ts"
import type { Side, PreparedConfig } from "#oracle/prepare.ts"
import { quoted, shell } from "#oracle/process.ts"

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
export interface ConfigRun {
	readonly label: string
	readonly out: string
	readonly history: History
	readonly fresh: Command
	readonly freshFiles: number
}

/** Copies the configuration's migrations directory, whole, to `to`, where it holds one. */
const keepMigrations = (
	config: PreparedConfig,
	to: string
): string => `rm -rf ${quoted(to)} && mkdir -p ${quoted(to)}
if [ -d ${quoted(config.migrations)} ]; then cp -a ${quoted(config.migrations)}/. ${quoted(to)}/; fi`

/** Removes the configuration's migrations directory, so its next draft is a fresh install's. */
export const dropMigrations = (config: PreparedConfig): string =>
	`rm -rf ${quoted(config.migrations)}`

/**
 * One configuration compiled by a side: where it commits a migration history, `grizzle check` over it and a draft on
 * top of it; then, its migrations directory removed, a fresh draft named `oracle`. Each draft's migrations directory is
 * kept under the run's `out/<label>/`; the committed one under `committed/`.
 */
export const compileConfig = Effect.fn("compileConfig")(function* (
	runDir: string,
	side: Side,
	config: PreparedConfig
) {
	const work = `${runDir}/${side.role}`
	const out = `${work}/out/${config.label}`
	const spawn = { cwd: config.dir, env: {} }
	yield* shell(`keep ${config.label}'s history`, keepMigrations(config, `${out}/committed`), spawn)
	const committed = (yield* filesOf(`${out}/committed`)).length > 0
	let history: History = { kind: "none" }
	if (committed) {
		const check = yield* grizzleAsk(
			side,
			config,
			config.file,
			{ kind: "check" },
			work,
			`${out}/env-check`
		)
		const generate = yield* grizzleAsk(
			side,
			config,
			config.file,
			{ kind: "draft" },
			work,
			`${out}/env-history`
		)
		yield* shell(
			`keep ${config.label}'s draft over its history`,
			keepMigrations(config, `${out}/history`),
			spawn
		)
		history = { kind: "committed", check, generate }
	}
	yield* shell(`remove ${config.label}'s migrations`, dropMigrations(config), spawn)
	const fresh = yield* grizzleAsk(
		side,
		config,
		config.file,
		{ kind: "draft" },
		work,
		`${out}/env-fresh`
	)
	yield* shell(`keep ${config.label}'s fresh draft`, keepMigrations(config, `${out}/fresh`), spawn)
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

/** One configuration's tier-1 verdict: each command's and each kept output's difference between the sides. */
export type ConfigVerdict =
	| {
			readonly kind: "compared"
			readonly label: string
			/** Each command either side ran that ended with status other than 0, which fails the configuration whatever the other did. */
			readonly failed: ReadonlyArray<string>
			readonly fresh: { readonly command: CommandDiff; readonly files: DirectoryDiff }
			readonly history:
				| { readonly kind: "none" }
				| {
						readonly kind: "committed"
						readonly check: CommandDiff
						readonly generate: CommandDiff
						readonly files: DirectoryDiff
				  }
				| { readonly kind: "oneSided" }
	  }
	| { readonly kind: "oneSided"; readonly label: string; readonly side: Side["role"] }

/** Each command of a side's run that ended with status other than 0, named. */
const failedOf = (role: Side["role"], ran: ConfigRun): ReadonlyArray<string> => {
	const named = (what: string, command: Command): ReadonlyArray<string> =>
		command.status === 0
			? []
			: [`the ${role}'s ${what} ended with status ${String(command.status)}`]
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
		const freshFiles = yield* compareDirectories(`${r.out}/fresh`, `${c.value.out}/fresh`)
		const fresh = { command: commandDiff(r.fresh, c.value.fresh), files: freshFiles }
		const rh = r.history
		const ch = c.value.history
		if (rh.kind === "committed" && ch.kind === "committed") {
			const files = yield* compareDirectories(`${r.out}/history`, `${c.value.out}/history`)
			verdicts.push({
				kind: "compared",
				label: r.label,
				failed: [...failedOf("reference", r), ...failedOf("candidate", c.value)],
				fresh,
				history: {
					kind: "committed",
					check: commandDiff(rh.check, ch.check),
					generate: commandDiff(rh.generate, ch.generate),
					files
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

/** The candidate's own commands of a configuration's compile: its fresh draft, and its check and draft over its history. */
export const commandsOf = (ran: ConfigRun): ReadonlyArray<Command> =>
	ran.history.kind === "committed"
		? [ran.fresh, ran.history.check, ran.history.generate]
		: [ran.fresh]
