/**
 * The command line's arguments, read into one closed command (docs/engine.md "6. The command line's own codes"): every
 * command names its configuration file, and nothing is defaulted.
 */

import { jsonString } from "@bjornpagen/grizzle-engine/protocol"
import { Array as Arr, String as Str } from "effect"

export type Command =
	| { readonly kind: "help" }
	| { readonly kind: "generate"; readonly config: string }
	| { readonly kind: "check"; readonly config: string }

export type Parsed =
	| { readonly kind: "command"; readonly command: Command }
	| { readonly kind: "malformed"; readonly detail: string }

/** What `grizzle --help` prints. */
export const usage = `Usage:
  grizzle generate <config>
      run the schema modules <config> lists, compile them, and write each module's generated pair
      (<m>.schema.g.js, <m>.schema.g.d.ts) and the openapi/ and mcp/ documents; delete the generated files
      the compile no longer answers. Never writes the snapshot or a migration.
  grizzle check <config>
      the same compile, writing nothing: exit 1 if a generated file is missing, differs or is no longer
      answered.

<config> is the configuration file, grizzle.config.ts by convention, absolute or relative to the directory
grizzle runs in; its directory is the project root every path is read from.

Exit status: 0 done, 1 refused (a schema's or the engine's refusal, a stale generated file), 2 malformed
arguments or configuration, 70 an engine or internal fault.`

const commands: Readonly<Record<"generate" | "check", (config: string) => Command>> = {
	generate: (config) => ({ kind: "generate", config }),
	check: (config) => ({ kind: "check", config })
}

const isCommandName = (name: string): name is keyof typeof commands =>
	name === "generate" || name === "check"

/** Reads the arguments after the program's own: `--help` or `-h` alone, or a command and its configuration. */
export const parseCommand = (argv: ReadonlyArray<string>): Parsed => {
	if (argv.length === 1 && (argv[0] === "--help" || argv[0] === "-h")) {
		return { kind: "command", command: { kind: "help" } }
	}
	const [name, config, ...rest] = argv
	if (name === undefined) {
		return { kind: "malformed", detail: "no command; grizzle --help lists them" }
	}
	if (!isCommandName(name)) {
		return {
			kind: "malformed",
			detail: `no command ${jsonString(name)}; grizzle --help lists them`
		}
	}
	if (config === undefined || config === "" || Str.startsWith("-")(config)) {
		return { kind: "malformed", detail: `grizzle ${name} takes its configuration file` }
	}
	if (Arr.isArrayNonEmpty(rest)) {
		return {
			kind: "malformed",
			detail: `grizzle ${name} takes no argument after its configuration: ${Arr.join(rest, " ")}`
		}
	}
	return { kind: "command", command: commands[name](config) }
}
