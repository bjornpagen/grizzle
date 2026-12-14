/**
 * The command line's arguments, read into one closed command: every command names its configuration file, and nothing
 * is defaulted. The exit statuses and codes are errors.ts's diagnosticOf.
 */

import {
	type Authorization,
	dropText,
	fillText,
	jsonString,
	readCanonical,
	renameText,
	setElements
} from "@bjornpagen/grizzle-engine/protocol"
import { Array as Arr, String as Str } from "effect"

/**
 * The renames, drops and fills a command declares, with the argument each entry came from by the entry's canonical
 * text, so a refusal of an authorization entry prints at the argument that wrote it.
 */
export interface Declared {
	readonly authorization: Authorization
	readonly arguments: ReadonlyMap<string, string>
}

export type Command =
	| { readonly kind: "help" }
	| { readonly kind: "generate"; readonly config: string }
	| { readonly kind: "check"; readonly config: string }
	| {
			readonly kind: "migrateNew"
			readonly config: string
			readonly name: string
			readonly declared: Declared
	  }
	| { readonly kind: "plan"; readonly config: string; readonly declared: Declared }
	| { readonly kind: "migrate"; readonly config: string; readonly lockWaitSeconds: number }

export type Parsed =
	| { readonly kind: "command"; readonly command: Command }
	| { readonly kind: "malformed"; readonly detail: string }

/** What `grizzle --help` prints. */
export const usage = `Usage:
  grizzle generate <config>
      run the schema modules <config> lists, compile them, and write each module's generated pair
      (<m>.schema.g.js, <m>.schema.g.d.ts), the openapi/ and mcp/ documents, admin/<key>.ts and reports/;
      delete the generated files the compile no longer answers. Never reads or writes migrations/.
  grizzle check <config>
      the same compile, writing nothing: exit 1 if a generated file is missing, differs or is no longer
      answered.
  grizzle migrate new <config> <name> [--rename <from>=<to>]... [--drop <name>]... [--fill <column>=<value>]...
      draft each changed installation's next migration as migrations/<key>/<n>_<name>/, with its
      snapshot.json and interface.json; an existing folder is never rewritten. <name> is lowercase letters
      and digits in words joined by _ or -. A rename keeps its class (<schema>.<relation> or
      <schema>.<relation>.<attribute>); a fill's <value> is a JSON literal.
  grizzle plan <config> [--rename <from>=<to>]... [--drop <name>]... [--fill <column>=<value>]...
      whether applying the drafts keeps every object a running binding still uses: one line per
      installation, compatible or breaking with the objects it would break; exit 1 if any is breaking.
  grizzle migrate <config> --lock-wait <seconds>
      apply each installation's committed folders, in order, to the database PostgreSQL's environment
      names (PGHOST, PGDATABASE, ...): each folder in one transaction under the installation's history
      lock, waited for at most <seconds> (a positive whole number); an applied folder is a no-op.

<config> is the configuration file, grizzle.config.ts by convention, absolute or relative to the directory
grizzle runs in; its directory is the project root every path is read from.

Exit status: 0 done, 1 refused (a schema's or the engine's refusal, a stale generated file, a breaking plan),
2 malformed arguments or configuration, 70 an engine or internal fault.`

const malformed = (detail: string): Parsed => ({ kind: "malformed", detail })

const isNfc = (text: string): boolean =>
	Str.isWellFormed(text) && Str.normalize("NFC")(text) === text

/** A canonical non-negative integer's text: `0`, or digits with no leading zero. */
const isIndexText = (text: string): boolean =>
	text === "0" ||
	(text !== "" &&
		!Str.startsWith("0")(text) &&
		Arr.every(Arr.fromIterable(text), (c) => c >= "0" && c <= "9"))

/** `text` split at its first `sep`: the text before it and after it, or none where `sep` is absent. */
const splitAt = (
	text: string,
	sep: string
): { readonly left: string; readonly right: string } | undefined => {
	const at = Str.indexOf(sep)(text)
	return at._tag === "None"
		? undefined
		: { left: Str.slice(0, at.value)(text), right: Str.slice(at.value + sep.length)(text) }
}

const isLowerWordChar = (c: string): boolean => (c >= "a" && c <= "z") || (c >= "0" && c <= "9")

/** A migration's name: lowercase letters and digits in words joined by `_` or `-`. */
const isMigrationName = (name: string): boolean => {
	let previous = "_"
	for (const c of name) {
		const separator = c === "_" || c === "-"
		if (!(separator ? previous !== "_" && previous !== "-" : isLowerWordChar(c))) {
			return false
		}
		previous = c
	}
	return name !== "" && previous !== "_" && previous !== "-"
}

type DeclaredRead =
	| { readonly kind: "read"; readonly declared: Declared }
	| { readonly kind: "malformed"; readonly detail: string }

/** Reads `--rename <from>=<to>`, `--drop <name>` and `--fill <column>=<value>`, as `--flag value` or `--flag=value`. */
const readDeclared = (command: string, args: ReadonlyArray<string>): DeclaredRead => {
	const renames: Array<{ readonly from: string; readonly to: string }> = []
	const drops: Array<string> = []
	const fills: Array<{ readonly column: string; readonly value: string }> = []
	const byText = new Map<string, string>()
	let i = 0
	while (i < args.length) {
		const arg = args[i] ?? ""
		const split = Str.startsWith("--")(arg) ? splitAt(arg, "=") : undefined
		const flag = split === undefined ? arg : split.left
		const inline = split !== undefined
		const value = split === undefined ? args[i + 1] : split.right
		if (!(flag === "--rename" || flag === "--drop" || flag === "--fill")) {
			return {
				kind: "malformed",
				detail: `grizzle ${command} takes --rename, --drop and --fill, not ${jsonString(arg)}`
			}
		}
		if (value === undefined || value === "") {
			return { kind: "malformed", detail: `${flag} takes a value` }
		}
		if (!isNfc(value)) {
			return { kind: "malformed", detail: `${flag} ${value}: names are NFC text` }
		}
		const written = inline ? arg : `${flag} ${value}`
		i += inline ? 1 : 2
		if (flag === "--drop") {
			drops.push(value)
			byText.set(dropText(value), written)
			continue
		}
		const pair = splitAt(value, "=")
		if (pair === undefined || pair.left === "" || pair.right === "") {
			return { kind: "malformed", detail: `${written}: ${flag} takes <left>=<right>` }
		}
		const { left, right } = pair
		if (flag === "--rename") {
			const r = { from: left, to: right }
			renames.push(r)
			byText.set(renameText(r), written)
			continue
		}
		const literal = readCanonical(right)
		if (literal.kind === "malformed") {
			return {
				kind: "malformed",
				detail: `${written}: the value is no canonical JSON literal: ${literal.detail}`
			}
		}
		const f = { column: left, value: right }
		fills.push(f)
		byText.set(fillText(f), written)
	}
	return { kind: "read", declared: { authorization: { renames, drops, fills }, arguments: byText } }
}

/** The argument an authorization path (`$.renames[0]`) of a request built from `declared` came from. */
export const argumentAt =
	(declared: Declared) =>
	(path: string): string | undefined => {
		const sets: ReadonlyArray<readonly [string, ReadonlyArray<string>]> = [
			["renames", setElements(Arr.map(declared.authorization.renames, renameText))],
			["drops", setElements(Arr.map(declared.authorization.drops, dropText))],
			["fills", setElements(Arr.map(declared.authorization.fills, fillText))]
		]
		for (const [set, texts] of sets) {
			const prefix = `$.${set}[`
			if (!Str.startsWith(prefix)(path)) {
				continue
			}
			const close = Str.indexOf("]")(path)
			const raw = close._tag === "Some" ? Str.slice(prefix.length, close.value)(path) : ""
			const suffix = close._tag === "Some" ? Str.slice(close.value + 1)(path) : ""
			const index = Number(raw)
			const text = isIndexText(raw) && Number.isSafeInteger(index) ? texts[index] : undefined
			const within = suffix === "" || Str.startsWith(".")(suffix) || Str.startsWith("[")(suffix)
			return text === undefined || close._tag === "None" || !within
				? undefined
				: declared.arguments.get(text)
		}
		return undefined
	}

/** Reads the arguments after the program's own. */
export const parseCommand = (argv: ReadonlyArray<string>): Parsed => {
	if (argv.length === 1 && (argv[0] === "--help" || argv[0] === "-h")) {
		return { kind: "command", command: { kind: "help" } }
	}
	const [name, ...after] = argv
	if (name === undefined) {
		return malformed("no command; grizzle --help lists them")
	}
	const isMigrateNew = name === "migrate" && after[0] === "new"
	const sub = isMigrateNew ? "migrate new" : name === "migrate new" ? "" : name
	const [config, ...rest] = isMigrateNew ? Arr.drop(after, 1) : after
	if (
		sub !== "generate" &&
		sub !== "check" &&
		sub !== "migrate new" &&
		sub !== "plan" &&
		sub !== "migrate"
	) {
		return malformed(`no command ${jsonString(name)}; grizzle --help lists them`)
	}
	if (config === undefined || config === "" || Str.startsWith("-")(config)) {
		return malformed(`grizzle ${sub} takes its configuration file`)
	}
	switch (sub) {
		case "generate":
		case "check":
			return Arr.isArrayNonEmpty(rest)
				? malformed(
						`grizzle ${sub} takes no argument after its configuration: ${Arr.join(rest, " ")}`
					)
				: { kind: "command", command: { kind: sub, config } }
		case "migrate new": {
			const [migration, ...flags] = rest
			if (migration === undefined || !isMigrationName(migration)) {
				return malformed(
					"grizzle migrate new takes its configuration file and the migration's name (lowercase letters and digits in words joined by _ or -)"
				)
			}
			const read = readDeclared(sub, flags)
			return read.kind === "malformed"
				? read
				: {
						kind: "command",
						command: { kind: "migrateNew", config, name: migration, declared: read.declared }
					}
		}
		case "migrate": {
			const [flag, seconds, ...extra] = rest
			const split = flag === undefined ? undefined : splitAt(flag, "=")
			const named = split === undefined ? flag : split.left
			const value = split === undefined ? seconds : split.right
			const more = split === undefined ? extra : Arr.drop(rest, 1)
			if (named !== "--lock-wait" || value === undefined || !isIndexText(value) || value === "0") {
				return malformed(
					"grizzle migrate takes its configuration file and --lock-wait <seconds>, a positive whole number"
				)
			}
			if (Arr.isArrayNonEmpty(more)) {
				return malformed(`grizzle migrate takes nothing after --lock-wait: ${Arr.join(more, " ")}`)
			}
			const lockWaitSeconds = Number(value)
			return Number.isSafeInteger(lockWaitSeconds)
				? { kind: "command", command: { kind: "migrate", config, lockWaitSeconds } }
				: malformed(`--lock-wait ${value}: past the safe integers`)
		}
		case "plan": {
			const read = readDeclared(sub, rest)
			return read.kind === "malformed"
				? read
				: { kind: "command", command: { kind: "plan", config, declared: read.declared } }
		}
	}
}
