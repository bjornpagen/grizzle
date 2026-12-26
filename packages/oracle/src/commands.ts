import { Array as Arr, Effect, String as Str } from "effect"
import type { Side, PreparedConfig } from "#oracle/prepare.ts"
import { hardened, isolated, run } from "#oracle/process.ts"

/**
 * A `grizzle` command's verdict as the tiers compare it: its exit status, its stdout and its stderr, each output's
 * mentions of the side's preparation written `<work>`.
 */
export interface Command {
	readonly status: number
	readonly stdout: string
	readonly stderr: string
}

/**
 * What the oracle asks of a side's command line, the same question for v1 and v2: draft the next migration (fresh, or
 * over a committed history), check the committed outputs, migrate a database, and check a database's drift and pending plan.
 */
export type Question =
	| { readonly kind: "draft" }
	| { readonly kind: "check" }
	| { readonly kind: "migrate"; readonly lockWaitSeconds: number }
	| { readonly kind: "drift" }
	| { readonly kind: "plan" }

/**
 * The command lines a command is on a side, in order: v1's `generate --name oracle` drafts and writes everything at once;
 * v2 drafts with `migrate new` and writes its generated modules with `generate`.
 */
const linesOf = (
	cli: Side["cli"],
	command: Question,
	file: string
): ReadonlyArray<ReadonlyArray<string>> => {
	switch (command.kind) {
		case "draft":
			return cli === "v1"
				? [["generate", file, "--name", "oracle"]]
				: [
						["migrate", "new", file, "oracle"],
						["generate", file]
					]
		case "check":
			return [["check", file]]
		case "migrate":
			return [["migrate", file, "--lock-wait", String(command.lockWaitSeconds)]]
		case "drift":
			return [["drift", file]]
		case "plan":
			return [["plan", file]]
	}
}

/**
 * Runs a command of a side for one configuration file in its directory, each command line in an environment of its own
 * under `env`, stopping at the first that exits other than 0; the outputs are every line's, joined, and the status
 * the last run's.
 */
export const grizzleAsk = Effect.fn("grizzleAsk")(function* (
	side: Side,
	config: PreparedConfig,
	file: string,
	asked: Question,
	work: string,
	env: string
) {
	let command: Command = { status: 0, stdout: "", stderr: "" }
	for (const [index, line] of linesOf(side.cli, asked, file).entries()) {
		const vars = yield* isolated(`${env}/${String(index)}`)
		const ran = yield* run("node", [...hardened, config.bin, ...line], {
			cwd: config.dir,
			env: vars
		})
		command = {
			status: ran.status,
			stdout: command.stdout + Str.replaceAll(work, "<work>")(ran.stdout),
			stderr: command.stderr + Str.replaceAll(work, "<work>")(ran.stderr)
		}
		if (ran.status !== 0) {
			break
		}
	}
	return command
})

/**
 * Whether a side's `plan` says nothing is pending: v1's exits 0 with every schema's line saying nothing to apply (it
 * exits 0 with folders to apply too); v2's exits 0 exactly when every installation's next generation is its first or
 * serves beside its committed one, none refused and none retiring.
 */
export const planClean = (cli: Side["cli"], plan: Command): boolean =>
	plan.status === 0 &&
	(cli === "v2" ||
		Arr.every(
			Arr.filter(Str.split(plan.stdout, "\n"), Str.isNonEmpty),
			Str.includes(": nothing to apply, at ")
		))
