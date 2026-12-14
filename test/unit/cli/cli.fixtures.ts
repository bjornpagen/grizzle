/** What the properties of cli.test.ts read: its spaces, models and helpers. */

import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { defined, nonEmpty } from "@bjornpagen/testing/assert"
import {
	aimed,
	array,
	boolean,
	characterOf,
	constant,
	element,
	type Gen,
	int,
	map,
	oneOf,
	option,
	shuffled,
	string,
	type Weighted,
	weighted,
	steeredAt,
	type Steered,
	steeredAtList
} from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, Record as Rec, String as Str } from "effect"
import type { StatedFormerSpace } from "#adapter/migrate/former-roles.ts"
import type {
	GrizzleConfig,
	InstallationModule,
	MigrationConnectionConfig
} from "#adapter/types/config.ts"
import type { CommandLine, GenerateMode, InstallationChoice } from "#cli/args.ts"
import {
	type ArgumentsRefused,
	type CliError,
	type CommandName,
	configSettings,
	formerRolePrefixFlag,
	generateFlags,
	lockWaitFlag,
	type MigrationNameRefused
} from "#cli/errors.ts"
import type { LoadedConfig } from "#cli/installations.ts"
import { maxIdentifierBytes, maxRolePrefixBytes } from "#compiler/core/identity.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { fileNameMaxBytes } from "#compiler/deploy/ledger/layout.ts"
import { type FolderNaming, type MigrationName } from "#compiler/deploy/render/folder.ts"
import type { RolePrefix } from "#compiler/plan/runtime.ts"
import { login, role } from "#compiler/public/schema.ts"
import { defineConfig } from "#index.ts"
import { repoRoot } from "#test/support/files.ts"
import { parsedKey } from "#test/support/kernel/naming.ts"
import { noDeclarations, parsedMigrationName } from "#test/support/migrate/kit.ts"
import { shop, type ShopWorkload } from "#test/support/pg/cli/fixture.ts"
import { offlineOwner, writeConfigText } from "#test/support/pg/cli/support.ts"
import { upTo } from "#test/support/up-to.ts"
/** The commands that draft, by generate's flags: generate, and draft-key, which digests its draft's inputs. */
type DraftingCommand = Extract<CommandName, "generate" | "draft-key">

/** The commands that take none of generate's flags: every command of the command line but the drafting ones (cli/errors.ts CommandName). */
type PlainCommand = Exclude<CommandName, DraftingCommand>

/** The commands over the committed files, which take `--installation` alone: every plain command but check. */
type DeployCommandName = Exclude<PlainCommand, "check">

/** Whether a plain command is one over the committed files, which takes `--installation`. */
const takesSchema = (command: PlainCommand): command is DeployCommandName => command !== "check"

/** The drafting commands, which the grammar draws alike. */
const draftingCommands: Arr.NonEmptyReadonlyArray<DraftingCommand> = ["generate", "draft-key"]

/** Whether a command is a drafting one. */
const isDrafting = (command: CommandName): command is DraftingCommand =>
	Arr.contains(draftingCommands, command)

/** What generate makes, as the grammar spells it: a draft, named or not, or a custom folder, always named. */
type GrammarMode =
	| { readonly kind: "draft"; readonly name: Option.Option<MigrationName> }
	| { readonly kind: "custom"; readonly name: MigrationName }

/**
 * A command line of the grammar: a plain command, with its `--installation` where it is one over the committed files (none
 * for check), or a drafting command with generate's mode and schema, over a configuration file.
 */
type GrammarLine =
	| {
			readonly command: Exclude<PlainCommand, "migrate" | "plan">
			readonly config: string
			readonly installation: Option.Option<string>
	  }
	| {
			/** plan, and the role prefix its `--former-role-prefix` states, where it gives one, as migrate takes it. */
			readonly command: "plan"
			readonly config: string
			readonly installation: Option.Option<string>
			readonly formerRolePrefix: Option.Option<string>
	  }
	| {
			/** migrate, its required `--lock-wait`, whole seconds, and the role prefix its `--former-role-prefix` states,
			 * where it gives one. */
			readonly command: "migrate"
			readonly config: string
			readonly installation: Option.Option<string>
			readonly lockWait: number
			readonly formerRolePrefix: Option.Option<string>
	  }
	| {
			readonly command: DraftingCommand
			readonly config: string
			readonly mode: GrammarMode
			readonly installation: Option.Option<string>
	  }

/** Whether a line is a drafting command's, with generate's mode and schema. */
const isDraftingLine = (
	line: GrammarLine
): line is Extract<GrammarLine, { readonly mode: GrammarMode }> => isDrafting(line.command)

/** One argument of a line, or one flag with its value: what a shuffle moves whole and a fault is injected between. */
interface Unit {
	readonly role:
		| "config"
		| "custom"
		| "name"
		| "installation"
		| typeof lockWaitFlag
		| typeof formerRolePrefixFlag
	readonly tokens: ReadonlyArray<string>
}

/** The roles of the valued flags a line draws: generate's `--name`, `--installation`, and migrate's `--lock-wait` and
 * `--former-role-prefix`. */
type ValuedRole = "name" | "installation" | typeof lockWaitFlag | typeof formerRolePrefixFlag

/** A line, and its units in the order drawn after the command. */
interface Spelled {
	readonly line: GrammarLine
	readonly units: ReadonlyArray<Unit>
}

/** Each plain command, keyed by the union itself, so a command the command line adds is a compile error here. */
const plainCommandSet: { readonly [C in PlainCommand]: null } = {
	check: null,
	plan: null,
	migrate: null,
	drift: null,
	"vacuum-analyze": null,
	reindex: null,
	names: null,
	roles: null,
	uninstall: null
}

const plainCommands: Arr.NonEmptyReadonlyArray<PlainCommand> = nonEmpty(
	Rec.keys(plainCommandSet),
	"the plain commands"
)

/** The parts of a drawn path: relative or absolute, with spaces, `=` and letters outside ASCII. */
const configParts = [
	"grizzle.config.ts",
	"db/",
	"./",
	"/srv/",
	"app",
	"a b",
	"é",
	"x=y",
	"config.mts"
] as const

/** A path, never starting with `-`. */
const configGen: Gen<string> = map(array(element(configParts), { min: 1, max: 3 }), (parts) =>
	Arr.join(parts, "")
)

/**
 * The parts of a drawn flag value: a --installation, which the parser hands on as given for generate to check against the
 * configuration, or the value of a flag a fault adds, whose line the parser refuses before checking any name.
 */
const valueParts = ["init", "add", "_", "note", "2", "Add Tier", "a=b", "é"] as const

/** A flag's value, never starting with `-`. */
const valueGen: Gen<string> = map(array(element(valueParts), { min: 1, max: 3 }), (parts) =>
	Arr.join(parts, "")
)

/** A name as long as a whole file name: the parser bounds no name, whose room is its folder's ordinal's question. */
const longestName = Arr.join(
	upTo(fileNameMaxBytes, () => "a"),
	""
)

/** The words of a drawn migration name, each of a folder name's shape. */
const nameWords = ["init", "add_tier", "note-2", "v2"] as const

/** A --name the parser admits, of a folder name's shape: words joined by `_`, or the longest name. */
const nameGen: Gen<MigrationName> = map(
	weighted([
		[8, map(array(element(nameWords), { min: 1, max: 3 }), (words) => Arr.join(words, "_"))],
		[1, constant(longestName)]
	]),
	parsedMigrationName
)

/**
 * A name of no folder name's shape, none starting with `-`: a drawn name broken once, by a character outside lowercase
 * ASCII, digits and the separators set into it, or a separator leading or trailing it or doubled inside it.
 */
const malformedGen: Gen<string> = (source) => {
	const name: string = source.draw(nameGen)
	const at = source.draw(int(0, name.length))
	const before = Str.slice(0, at)(name)
	const after = Str.slice(at)(name)
	return source.draw(
		oneOf<string>([
			map(characterOf(["A", "Z", " ", "é", "=", ".", "/"]), (ch) => `${before}${ch}${after}`),
			constant(`_${name}`),
			map(characterOf(["_", "-"]), (separator) => `${name}${separator}`),
			map(characterOf(["_", "-"]), (separator) => `${before}_${separator}${after}`)
		])
	)
}

/**
 * The seconds a drawn `--lock-wait` gives: none, and a whole number of seconds up to an hour, which the parser reads as
 * given, never bounding it.
 */
const lockWaitGen: Gen<number> = weighted([
	[1, constant(0)],
	[4, int(1, 3600)]
])

/** The words of a drawn role prefix, each lowercase ASCII led by a letter and none `pg`. */
const prefixWords = ["gz", "c", "app", "t1", "x9"] as const

/**
 * A `--former-role-prefix` the role prefix rule admits: its words joined by single `_`s, a letter first, never `pg` nor
 * led by `pg_`, far below maxRolePrefixBytes (test/unit/cli/former-role-prefix holds the rule's refusals).
 */
const formerPrefixGen: Gen<string> = map(array(element(prefixWords), { min: 1, max: 3 }), (words) =>
	Arr.join(words, "_")
)

/** A plain command's line: its configuration file, a drawn `--installation` where the command takes one, and migrate's
 * `--lock-wait` and drawn `--former-role-prefix`. */
const plainLineGen =
	(command: PlainCommand): Gen<GrammarLine> =>
	(source) => {
		const config = source.draw(configGen)
		const installation = takesSchema(command)
			? source.draw(option(valueGen))
			: Option.none<string>()
		return command === "migrate"
			? {
					command,
					config,
					installation,
					lockWait: source.draw(lockWaitGen),
					formerRolePrefix: source.draw(option(formerPrefixGen))
				}
			: command === "plan"
				? { command, config, installation, formerRolePrefix: source.draw(option(formerPrefixGen)) }
				: { command, config, installation }
	}

const lineGen: Gen<GrammarLine> = oneOf<GrammarLine>([
	(source) => source.draw(plainLineGen(source.draw(element(plainCommands)))),
	(source) => ({
		command: source.draw(element(draftingCommands)),
		config: source.draw(configGen),
		mode: source.draw(
			oneOf<GrammarMode>([
				map(option(nameGen), (name) => ({ kind: "draft", name })),
				map(nameGen, (name) => ({ kind: "custom", name }))
			])
		),
		installation: source.draw(option(valueGen))
	})
])

/** A valued flag's unit, spelled `--flag value` or `--flag=value`. */
const valuedGen =
	(role: ValuedRole, value: string): Gen<Unit> =>
	(source) => ({
		role,
		tokens: source.draw(boolean) ? [`--${role}=${value}`] : [`--${role}`, value]
	})

/** The unit of a valued flag a line gives, none when it gives none. */
const flagOf =
	(role: ValuedRole, value: Option.Option<string>): Gen<ReadonlyArray<Unit>> =>
	(source) =>
		Option.match(value, {
			onNone: () => [],
			onSome: (given) => [source.draw(valuedGen(role, given))]
		})

/** The units of a line, each flag spelled either way. */
const unitsOf =
	(line: GrammarLine): Gen<ReadonlyArray<Unit>> =>
	(source) => {
		const config: Unit = { role: "config", tokens: [line.config] }
		if (!isDraftingLine(line)) {
			return [
				config,
				...source.draw(flagOf("installation", line.installation)),
				...(line.command === "migrate"
					? [source.draw(valuedGen(lockWaitFlag, String(line.lockWait)))]
					: []),
				...(line.command === "migrate" || line.command === "plan"
					? source.draw(flagOf(formerRolePrefixFlag, line.formerRolePrefix))
					: [])
			]
		}
		const custom: ReadonlyArray<Unit> =
			line.mode.kind === "custom" ? [{ role: "custom", tokens: ["--custom"] }] : []
		const name = line.mode.kind === "custom" ? Option.some(line.mode.name) : line.mode.name
		return [
			config,
			...custom,
			...source.draw(flagOf("name", name)),
			...source.draw(flagOf("installation", line.installation))
		]
	}

/** A line `lines` draws, its units in any order. */
const spelledOf =
	(lines: Gen<GrammarLine>): Gen<Spelled> =>
	(source) => {
		const line = source.draw(lines)
		const units = source.draw(unitsOf(line))
		return { line, units: source.draw(shuffled(units, { min: units.length, max: units.length })) }
	}

const spelledGen: Gen<Spelled> = spelledOf(lineGen)

/**
 * The grammar's lines, and for a witness while a plain command is pending, a line of that command: half the lines are
 * generate's, so each plain command is a fourteenth of the rest, which a floor of fifty cases misses one time in forty;
 * and while `--former-role-prefix` is pending, a migrate or plan line that gives one.
 */
export const spelledSpace: Steered<Spelled, GrammarFeature> = steeredAtList(spelledGen, [
	...Arr.map(plainCommands, (command) => [command, spelledOf(plainLineGen(command))] as const),
	[
		"--former-role-prefix",
		spelledOf(
			oneOf<GrammarLine>([
				(source) => ({
					command: "migrate",
					config: source.draw(configGen),
					installation: source.draw(option(valueGen)),
					lockWait: source.draw(lockWaitGen),
					formerRolePrefix: Option.some(source.draw(formerPrefixGen))
				}),
				(source) => ({
					command: "plan",
					config: source.draw(configGen),
					installation: source.draw(option(valueGen)),
					formerRolePrefix: Option.some(source.draw(formerPrefixGen))
				})
			])
		)
	]
])

export const argvOf = (command: string, units: ReadonlyArray<Unit>): ReadonlyArray<string> => [
	command,
	...Arr.flatMap(units, (u) => u.tokens)
]

/** The installations a line's drawn `--installation` chooses: every one where it gives none. */
const choiceOf = (schema: Option.Option<string>): InstallationChoice =>
	Option.match(schema, {
		onNone: (): InstallationChoice => ({ kind: "every" }),
		onSome: (name): InstallationChoice => ({ kind: "named", name })
	})

/** The space a line's drawn `--former-role-prefix` states its crossing's former roles under: the prefix's, stated; none
 * where it gives none, unstated, never a default space. */
const formerRolesOf = (prefix: Option.Option<string>): StatedFormerSpace =>
	Option.match(prefix, {
		onNone: (): StatedFormerSpace => ({ kind: "unstated" }),
		onSome: (given): StatedFormerSpace => ({
			kind: "stated",
			space: { kind: "prefixed", prefix: trusted<RolePrefix>(given) }
		})
	})

/** What the parser must read a line of the grammar as. */
export const meaningOf = (line: GrammarLine): CommandLine => {
	if (!isDraftingLine(line)) {
		if (line.command === "migrate") {
			return {
				kind: "deploy",
				config: line.config,
				command: {
					kind: "migrate",
					installation: choiceOf(line.installation),
					lockWait: { millis: line.lockWait * 1000 },
					formerRoles: formerRolesOf(line.formerRolePrefix),
					ready: { kind: "immediate" }
				}
			}
		}
		if (line.command === "plan") {
			return {
				kind: "deploy",
				config: line.config,
				command: {
					kind: "plan",
					installation: choiceOf(line.installation),
					formerRoles: formerRolesOf(line.formerRolePrefix)
				}
			}
		}
		return takesSchema(line.command)
			? {
					kind: "deploy",
					config: line.config,
					command: { kind: line.command, installation: choiceOf(line.installation) }
				}
			: { kind: "compile", config: line.config, command: { kind: "check" }, phases: "silent" }
	}
	const mode: GenerateMode =
		line.mode.kind === "custom"
			? { kind: "custom", name: line.mode.name }
			: {
					kind: "draft",
					naming: Option.match(line.mode.name, {
						onNone: (): FolderNaming => ({ kind: "derived" }),
						onSome: (name): FolderNaming => ({ kind: "named", name })
					}),
					declared: noDeclarations
				}
	return {
		kind: "compile",
		config: line.config,
		command: { kind: line.command, mode, installation: choiceOf(line.installation) },
		phases: "silent"
	}
}

/** What an accepted line reaches. */
export type GrammarFeature =
	| PlainCommand
	| "draft-key"
	| "a draft named after its change"
	| "a draft named by --name"
	| "a custom migration"
	| "--installation"
	| "--former-role-prefix"
	| "a flag spelled --flag=value"
	| "a flag spelled --flag value"
	| "the configuration file after a flag"

export const grammarFeatures = [
	...plainCommands,
	"draft-key",
	"a draft named after its change",
	"a draft named by --name",
	"a custom migration",
	"--installation",
	"--former-role-prefix",
	"a flag spelled --flag=value",
	"a flag spelled --flag value",
	"the configuration file after a flag"
] as const satisfies ReadonlyArray<GrammarFeature>

export const grammarNotes = (s: Spelled): ReadonlyArray<GrammarFeature> => {
	const line = s.line
	const flags = Arr.filter(
		s.units,
		(u) =>
			u.role === "name" ||
			u.role === "installation" ||
			u.role === lockWaitFlag ||
			u.role === formerRolePrefixFlag
	)
	return Arr.flatMap(
		[
			...Arr.map(plainCommands, (c) => [c, line.command === c] as const),
			["draft-key", line.command === "draft-key"],
			[
				"a draft named after its change",
				isDraftingLine(line) && line.mode.kind === "draft" && Option.isNone(line.mode.name)
			],
			[
				"a draft named by --name",
				isDraftingLine(line) && line.mode.kind === "draft" && Option.isSome(line.mode.name)
			],
			["a custom migration", isDraftingLine(line) && line.mode.kind === "custom"],
			["--installation", Option.isSome(line.installation)],
			[
				"--former-role-prefix",
				(line.command === "migrate" || line.command === "plan") &&
					Option.isSome(line.formerRolePrefix)
			],
			["a flag spelled --flag=value", Arr.some(flags, (u) => u.tokens.length === 1)],
			["a flag spelled --flag value", Arr.some(flags, (u) => u.tokens.length === 2)],
			["the configuration file after a flag", s.units[0]?.role !== "config"]
		] satisfies ReadonlyArray<readonly [GrammarFeature, boolean]>,
		([feature, holds]) => (holds ? [feature] : [])
	)
}

/** How a command line fails to parse: as ArgumentsRefused says, or by a --name of no folder name's shape. */
export type FaultKind = ArgumentsRefused["fault"]["kind"] | MigrationNameRefused["_tag"]

export const faultKinds = [
	"unknownCommand",
	"noConfig",
	"unexpectedArgument",
	"unknownOption",
	"repeatedFlag",
	"flagWithoutValue",
	"unnamedCustom",
	"noLockWait",
	"badLockWait",
	"MigrationNameRefused"
] as const satisfies ReadonlyArray<FaultKind>

/** One fault injected into a line of the grammar: the command line it makes, and how the parser must refuse it. */
interface Fault {
	readonly argv: ReadonlyArray<string>
	readonly kind: FaultKind
}

/** `unit` inserted among `units` at a drawn boundary, never inside one. */
const insertedGen =
	(units: ReadonlyArray<Unit>, unit: Unit): Gen<ReadonlyArray<Unit>> =>
	(source) => {
		const at = source.draw(int(0, units.length))
		return [...units.slice(0, at), unit, ...units.slice(at)]
	}

/** The commands, the drafting ones and the plain ones. */
const commands: ReadonlyArray<string> = [...draftingCommands, ...plainCommands]

/** The flags a command takes, by name: generate's switches, valued flags and repeated flags. */
const flagNames: Arr.NonEmptyReadonlyArray<string> = [
	...generateFlags.switches,
	...generateFlags.valued,
	...generateFlags.repeated
]

/** The drafting commands' names, as a word of a command line reads them. */
const draftingNames: ReadonlyArray<string> = draftingCommands

/**
 * The options the usage gives each command (usage.ts helpText), as a refusal of another option names them: generate's
 * flags for the drafting commands, `--phases` alone for check, `--installation`, `--lock-wait` and `--former-role-prefix` for
 * migrate, `--installation` and `--former-role-prefix` for plan, and `--installation` alone for the rest.
 */
export const optionsTaken = (command: string): ReadonlyArray<string> =>
	Arr.contains(draftingNames, command)
		? Arr.map(flagNames, (f) => `--${f}`)
		: command === "check"
			? ["--phases"]
			: command === "migrate"
				? ["--installation", `--${lockWaitFlag}`, `--${formerRolePrefixFlag}`]
				: command === "plan"
					? ["--installation", `--${formerRolePrefixFlag}`]
					: ["--installation"]

/** Whether `token` is an option some command takes: a flag, a valued or repeated flag with its value, or the help. */
const knownOption = (token: string): boolean =>
	token === "--help" ||
	token === "-h" ||
	Arr.some(
		[lockWaitFlag, formerRolePrefixFlag],
		(f) => token === `--${f}` || Str.startsWith(`--${f}=`)(token)
	) ||
	Arr.some(
		flagNames,
		(f) =>
			token === `--${f}` ||
			(!Arr.contains(generateFlags.switches, f) && Str.startsWith(`--${f}=`)(token))
	)

/** A few letters, the ones the commands and flags are spelled in among them. */
const lettersGen: Gen<string> = string(characterOf(["a", "e", "m", "n", "r", "s", "x", "y"]), {
	min: 1,
	max: 6
})

/** A token broken by a capital after its leading dashes, a letter no flag is spelled with. */
const brokenOption = (token: string): string => {
	const at = Option.getOrElse(
		Arr.findFirstIndex(Str.split(token, ""), (ch) => ch !== "-"),
		() => token.length
	)
	return `${Str.slice(0, at)(token)}X${Str.slice(at)(token)}`
}

/**
 * An option no command takes: a flag broken once (capitalized, a letter more or less, a dash more or less, a switch
 * given a value), a word after two dashes, a letter after one but the help's, or a lone dash. A drawn token a command
 * does take (a letter more that spells another flag, a word that is one) is broken again by a capital after its dashes,
 * which no flag holds, so every draw is unknown by construction.
 */
const unknownOptionGen: Gen<string> = map(
	oneOf<string>([
		(source) => {
			const f = source.draw(element(flagNames))
			return source.draw(
				oneOf<string>([
					constant(`--${Str.capitalize(f)}`),
					map(characterOf(["s", "x"]), (ch) => `--${f}${ch}`),
					constant(`--${Str.slice(0, -1)(f)}`),
					constant(`---${f}`),
					constant(`-${f}`),
					map(lettersGen, (value) => `--${f}=${value}`)
				])
			)
		},
		map(lettersGen, (word) => `--${word}`),
		map(characterOf(["x", "n", "s", "c"]), (letter) => `-${letter}`),
		constant("-")
	]),
	(token) => (knownOption(token) ? brokenOption(token) : token)
)

/**
 * A word that is no command: a command broken once (capitalized, a letter more or less, two dashes before it), a word
 * of letters, or the empty word. A drawn word that is a command is capitalized, which no command is, so every draw is
 * unknown by construction.
 */
const unknownCommandGen: Gen<string> = map(
	oneOf<string>([
		(source) => {
			const command = source.draw(element(nonEmpty(commands, "a command")))
			return source.draw(
				oneOf<string>([
					constant(Str.capitalize(command)),
					map(characterOf(["s", "x"]), (ch) => `${command}${ch}`),
					constant(Str.slice(0, -1)(command)),
					constant(`--${command}`)
				])
			)
		},
		lettersGen,
		constant("")
	]),
	(word) => (Arr.contains(commands, word) ? Str.capitalize(word) : word)
)

/** A valued flag's unit with a drawn value, either spelling. */
const valuedUnit =
	(role: ValuedRole): Gen<Unit> =>
	(source) =>
		source.draw(valuedGen(role, source.draw(valueGen)))

/**
 * The faults of a valued flag `role` a line takes, among `units`: the flag given twice (repeatedFlag), and given no
 * value, empty, last, or before another flag (flagWithoutValue); and for `--name`, an attached value that starts with
 * `-`, which the name's own grammar refuses (MigrationNameRefused), never as no value.
 */
const valuedFaults = (
	role: ValuedRole,
	units: ReadonlyArray<Unit>,
	fault: (kind: FaultKind) => (edited: ReadonlyArray<Unit>) => Fault
): ReadonlyArray<Gen<Fault>> => {
	const rest = Arr.filter(units, (u) => u.role !== role)
	const attachedDash: Gen<Fault> = (source) =>
		fault("MigrationNameRefused")(source.draw(insertedGen(rest, { role, tokens: ["--name=-bad"] })))
	return [
		(source) => {
			const present = Arr.some(units, (u) => u.role === role)
			const once = source.draw(insertedGen(units, source.draw(valuedUnit(role))))
			return fault("repeatedFlag")(
				present ? once : source.draw(insertedGen(once, source.draw(valuedUnit(role))))
			)
		},
		(source) => {
			const spelled = source.draw(element(["empty", "last", "a flag after it"] as const))
			switch (spelled) {
				case "empty":
					return fault("flagWithoutValue")(
						source.draw(insertedGen(rest, { role, tokens: [`--${role}=`] }))
					)
				case "last":
					return fault("flagWithoutValue")([...rest, { role, tokens: [`--${role}`] }])
				case "a flag after it":
					return fault("flagWithoutValue")(
						source.draw(
							insertedGen(rest, {
								role,
								tokens: [`--${role}`, source.draw(element(["-x", "--custom", "--installation=s"]))]
							})
						)
					)
			}
		},
		...(role === "name" ? [attachedDash] : [])
	]
}

/** Values of `--lock-wait` that are no whole number of seconds, none starting with `-`, which reads as no value. */
const badLockWaits = ["1.5", "x", "2s", "1e3", "+3", "\u0663", " 2"] as const

/** migrate's line `units` with its `--lock-wait` left out (noLockWait), or given a value of no whole number of seconds
 * (badLockWait). */
const lockWaitFaultOf =
	(kind: "noLockWait" | "badLockWait", units: ReadonlyArray<Unit>): Gen<Fault> =>
	(source) => {
		const rest = Arr.filter(units, (u) => u.role !== lockWaitFlag)
		const edited =
			kind === "noLockWait"
				? rest
				: source.draw(
						insertedGen(
							rest,
							source.draw(valuedGen(lockWaitFlag, source.draw(element(badLockWaits))))
						)
					)
		return { argv: argvOf("migrate", edited), kind }
	}

const faultsOf = (s: Spelled): Gen<Fault> => {
	const { line, units } = s
	const command = line.command
	const fault =
		(kind: FaultKind) =>
		(edited: ReadonlyArray<Unit>): Fault => ({ argv: argvOf(command, edited), kind })
	const without = (role: Unit["role"]): ReadonlyArray<Unit> =>
		Arr.filter(units, (u) => u.role !== role)
	const common: Arr.NonEmptyReadonlyArray<Gen<Fault>> = [
		map(unknownCommandGen, (word): Fault => ({
			argv: argvOf(word, units),
			kind: "unknownCommand"
		})),
		constant(fault("noConfig")(without("config"))),
		map(insertedGen(without("config"), { role: "config", tokens: [""] }), fault("noConfig")),
		(source) => {
			const second: Unit = { role: "config", tokens: [source.draw(configGen)] }
			return fault("unexpectedArgument")(source.draw(insertedGen(units, second)))
		},
		(source) => {
			const unknown: Unit = { role: "custom", tokens: [source.draw(unknownOptionGen)] }
			return fault("unknownOption")(source.draw(insertedGen(units, unknown)))
		}
	]
	if (!isDrafting(command)) {
		/** The flags the command does not take: generate's, every one for check and `--custom` and `--name` for the
		 * rest, `--lock-wait` for every command but migrate, and `--former-role-prefix` for every command but migrate
		 * and plan. */
		const untaken: ReadonlyArray<Gen<Unit>> = [
			constant({ role: "custom", tokens: ["--custom"] }),
			valuedUnit("name"),
			...(takesSchema(command) ? [] : [valuedUnit("installation")]),
			...(command === "migrate" ? [] : [valuedUnit(lockWaitFlag)]),
			...(command === "migrate" || command === "plan" ? [] : [valuedUnit(formerRolePrefixFlag)])
		]
		/** migrate's own faults: no `--lock-wait`, one of no whole number of seconds, and each of its valued flags'. */
		const lockWaitFaults: ReadonlyArray<Gen<Fault>> =
			command === "migrate"
				? [
						lockWaitFaultOf("noLockWait", units),
						lockWaitFaultOf("badLockWait", units),
						...valuedFaults(lockWaitFlag, units, fault)
					]
				: []
		/** migrate's and plan's `--former-role-prefix` faults: given twice, or given no value. */
		const formerFaults: ReadonlyArray<Gen<Fault>> =
			command === "migrate" || command === "plan"
				? valuedFaults(formerRolePrefixFlag, units, fault)
				: []
		return oneOf<Fault>([
			...common,
			(source) =>
				fault("unknownOption")(
					source.draw(insertedGen(units, source.draw(oneOf(nonEmpty(untaken, "an untaken flag")))))
				),
			...(takesSchema(command) ? valuedFaults("installation", units, fault) : []),
			...lockWaitFaults,
			...formerFaults
		])
	}
	const custom: Unit = { role: "custom", tokens: ["--custom"] }
	return oneOf<Fault>([
		...common,
		(source) => {
			const present = Arr.some(units, (u) => u.role === "custom")
			const once = source.draw(insertedGen(units, custom))
			return fault("repeatedFlag")(present ? once : source.draw(insertedGen(once, custom)))
		},
		...valuedFaults("name", units, fault),
		...valuedFaults("installation", units, fault),
		(source) => {
			const unnamed = without("name")
			return fault("unnamedCustom")(
				Arr.some(unnamed, (u) => u.role === "custom")
					? unnamed
					: source.draw(insertedGen(unnamed, { role: "custom", tokens: ["--custom"] }))
			)
		},
		(source) => {
			const misnamed = source.draw(valuedGen("name", source.draw(malformedGen)))
			return fault("MigrationNameRefused")(source.draw(insertedGen(without("name"), misnamed)))
		}
	])
}

/** How a line asks for the usage: no argument at all, or a line of the grammar or a fault with a help flag anywhere. */
export type HelpFeature = "--help" | "-h" | "no argument"

type Help =
	| { readonly kind: "no argument" }
	| { readonly kind: "--help" | "-h"; readonly argv: ReadonlyArray<string> }

export const helpGen: Gen<Help> = weighted<Help>([
	[1, constant({ kind: "no argument" })],
	[
		8,
		(source) => {
			const argv = source.draw(
				oneOf<ReadonlyArray<string>>([
					map(spelledGen, (s) => argvOf(s.line.command, s.units)),
					(inner) => inner.draw(faultsOf(inner.draw(spelledGen))).argv
				])
			)
			const at = source.draw(int(0, argv.length))
			const flag = source.draw(element(["--help", "-h"] as const))
			return { kind: flag, argv: [...argv.slice(0, at), flag, ...argv.slice(at)] }
		}
	]
])

/** The declared schemas a configuration draws from, each the shop fixture under its own name. */
const schemaNames = ["CfgA", "CfgB", "CfgC"] as const
type SchemaName = (typeof schemaNames)[number]

/** One configured schema: the shop under a name, at a version, its login owning a workload. */
interface SchemaEntry {
	readonly name: SchemaName
	readonly version: 1 | 2
	readonly workload: ShopWorkload
}

/** How the migrations directory is given: relative to the configuration file's directory, or absolute. */
type MigrationsForm = "db" | "./db/mig" | "nested/dir/" | "../up" | "absolute"

/** A rolePrefixBytes that is no integer from 0 to maxRolePrefixBytes: below it, past it, a fraction, or a text. */
type MalformedBound = "-1" | "past the most" | "a fraction" | "a text"

/** A malformed bound's value, as JavaScript would set it past defineConfig's type. */
const malformedBound: { readonly [M in MalformedBound]: unknown } = {
	"-1": -1,
	"past the most": maxRolePrefixBytes + 1,
	"a fraction": 1.5,
	"a text": "13"
}

/**
 * The role prefix of the connection a configuration without a planted fault gives: none; one exactly as long as its
 * rolePrefixBytes; or one byte longer, which every command that connects refuses.
 */
type ConnectionPrefix = "none" | "at the bound" | "past the bound"

/** What a configuration's value is that no configuration is. */
type Nonobject = "undefined" | "a list" | "a text" | "a number"

/** One fault planted into a configuration, by where it stands. */
type ConfigFault =
	| { readonly kind: "none" }
	| { readonly kind: "not an object"; readonly value: Nonobject }
	| { readonly kind: "a plain object" }
	| { readonly kind: "an unknown setting"; readonly setting: "poolSize" | "migration" | "schema" }
	| {
			readonly kind: "a setting a getter throws"
			readonly setting: "installations" | "migrations" | "rolePrefixBytes" | "connection"
	  }
	| {
			readonly kind: "a setting left out"
			readonly setting: "installations" | "migrations" | "rolePrefixBytes" | "connection"
	  }
	| { readonly kind: "an export left out"; readonly export: "schema" | "logins" }
	| { readonly kind: "an empty migrations path" }
	| { readonly kind: "a rolePrefixBytes no bound"; readonly value: MalformedBound }
	| { readonly kind: "a role past the limit under the prefix"; readonly of: number }
	| { readonly kind: "no key" }
	| { readonly kind: "a key the rule refuses"; readonly key: "CfgA" | "cfg_a" | "pg" | "grizzle" }
	| {
			readonly kind: "a schema entry no schema value"
			readonly of: number
			readonly entry: "a relation" | "an object" | "a login"
	  }
	| { readonly kind: "a login over an unlisted schema"; readonly at: number }
	| { readonly kind: "a login over another version"; readonly of: number; readonly at: number }
	| { readonly kind: "a login named as a role"; readonly of: number }
	| { readonly kind: "a login listed twice"; readonly of: number }
	| { readonly kind: "a login entry no login value"; readonly at: number }

type ConfigFaultKind = ConfigFault["kind"]

interface ConfigSketch {
	readonly schemas: ReadonlyArray<SchemaEntry>
	/** The schemas whose login is listed, by index, in the order listed. */
	readonly logins: ReadonlyArray<number>
	readonly migrations: MigrationsForm
	/** Whether the connection's port is out of range, which only migrate and drift read. */
	readonly broken: boolean
	/** The bytes of the longest role prefix its installations are under (rolePrefixBytes). */
	readonly rolePrefixBytes: number
	/** The role prefix its connection gives, against rolePrefixBytes. */
	readonly connectionPrefix: ConnectionPrefix
	/** A login planted beside the listed ones whose PostgreSQL role fills 63 bytes exactly under the prefix, over the
	 * schema at this index; none where none is planted. */
	readonly atLimit: Option.Option<number>
	readonly fault: ConfigFault
}

const entryGen: Gen<Omit<SchemaEntry, "name">> = (source) => ({
	version: source.draw(element<1 | 2>([1, 2])),
	workload: source.draw(element<ShopWorkload>(["full", "withoutByName", "none"]))
})

/** Each fault a configuration is planted with, in the order its situations are listed. */
export const configFaultKinds = [
	"not an object",
	"a plain object",
	"an unknown setting",
	"a setting a getter throws",
	"a setting left out",
	"an export left out",
	"an empty migrations path",
	"a rolePrefixBytes no bound",
	"a role past the limit under the prefix",
	"no key",
	"a key the rule refuses",
	"a schema entry no schema value",
	"a login over an unlisted schema",
	"a login over another version",
	"a login named as a role",
	"a login listed twice",
	"a login entry no login value"
] as const satisfies ReadonlyArray<ConfigFaultKind>

/** A fault of kind `K`, drawn for a configuration of `schemas` schemas whose listed logins are `logins`. */
type FaultGen<K extends ConfigFaultKind> = (
	schemas: number,
	logins: ReadonlyArray<number>
) => Gen<Extract<ConfigFault, { readonly kind: K }>>

/** Each planted fault's draw, by its kind: the space aims a case at each (sketchSpace), and a free case draws any. */
const faultGens: { readonly [K in Exclude<ConfigFaultKind, "none">]: FaultGen<K> } = {
	"not an object": () =>
		map(element<Nonobject>(["undefined", "a list", "a text", "a number"]), (value) => ({
			kind: "not an object",
			value
		})),
	"a plain object": () => constant({ kind: "a plain object" }),
	"an unknown setting": () =>
		map(element(["poolSize", "migration", "schema"] as const), (setting) => ({
			kind: "an unknown setting",
			setting
		})),
	"a setting a getter throws": () =>
		map(
			element(["installations", "migrations", "rolePrefixBytes", "connection"] as const),
			(setting) => ({ kind: "a setting a getter throws", setting })
		),
	"a setting left out": () =>
		map(
			element(["installations", "migrations", "rolePrefixBytes", "connection"] as const),
			(setting) => ({
				kind: "a setting left out",
				setting
			})
		),
	"an export left out": () =>
		map(element(["schema", "logins"] as const), (exported) => ({
			kind: "an export left out",
			export: exported
		})),
	"an empty migrations path": () => constant({ kind: "an empty migrations path" }),
	"a rolePrefixBytes no bound": () =>
		map(element<MalformedBound>(["-1", "past the most", "a fraction", "a text"]), (value) => ({
			kind: "a rolePrefixBytes no bound",
			value
		})),
	"a role past the limit under the prefix": (schemas) =>
		map(int(0, schemas - 1), (of) => ({ kind: "a role past the limit under the prefix", of })),
	"no key": () => constant({ kind: "no key" }),
	"a key the rule refuses": () =>
		map(element(["CfgA", "cfg_a", "pg", "grizzle"] as const), (key) => ({
			kind: "a key the rule refuses",
			key
		})),
	"a schema entry no schema value": (schemas) => (source) => ({
		kind: "a schema entry no schema value",
		of: source.draw(int(0, schemas - 1)),
		entry: source.draw(element(["a relation", "an object", "a login"] as const))
	}),
	"a login over an unlisted schema": () =>
		map(int(0, 1), (at) => ({ kind: "a login over an unlisted schema", at })),
	"a login over another version": (schemas) => (source) => ({
		kind: "a login over another version",
		of: source.draw(int(0, schemas - 1)),
		at: source.draw(int(0, 1))
	}),
	"a login named as a role": (schemas) =>
		map(int(0, schemas - 1), (of) => ({ kind: "a login named as a role", of })),
	"a login listed twice": (schemas) =>
		map(int(0, schemas - 1), (of) => ({ kind: "a login listed twice", of })),
	"a login entry no login value": () =>
		map(int(0, 1), (at) => ({ kind: "a login entry no login value", at }))
}

/** The faults that apply to a configuration of `schemas` schemas whose listed logins are `logins`: none, or any one. */
const configFaultGen = (schemas: number, logins: ReadonlyArray<number>): Gen<ConfigFault> =>
	weighted<ConfigFault>([
		[6, constant({ kind: "none" })],
		...Arr.map(configFaultKinds, (kind): Weighted<ConfigFault> => [
			1,
			faultGens[kind](schemas, logins)
		])
	])

/**
 * What a sketch is drawn toward, each left to its draw where absent: its planted fault, drawn from `fault`; and a
 * configuration with no fault whose connection is whole and gives a prefix against the declared one, and maybe plants
 * a login at the limit under it (`connection`).
 */
interface SketchAim {
	readonly fault?: (schemas: number, logins: ReadonlyArray<number>) => Gen<ConfigFault>
	readonly connection?: { readonly prefix: ConnectionPrefix; readonly atLimit: boolean }
}

/** A sketch drawn toward `aim` (SketchAim). */
const sketchOf =
	(aim: SketchAim): Gen<ConfigSketch> =>
	(source) => {
		const names = source.draw(shuffled(schemaNames, { min: 1, max: schemaNames.length }))
		const schemas = Arr.map(names, (name) => ({ name, ...source.draw(entryGen) }))
		const logins = source.draw(
			shuffled(
				upTo(schemas.length, (i) => i),
				{ min: 0, max: schemas.length }
			)
		)
		const connection = aim.connection
		const fault: ConfigFault =
			connection === undefined
				? source.draw((aim.fault ?? configFaultGen)(schemas.length, logins))
				: { kind: "none" }
		/** A role under the prefix exists only where there is one: a planted role's case declares a prefix of a byte at
		 * least, as does one aimed at a connection's prefix. */
		const prefixed =
			fault.kind === "a role past the limit under the prefix" ||
			connection !== undefined ||
			source.draw(boolean)
		const atLimit =
			connection === undefined
				? option(int(0, schemas.length - 1))
				: connection.atLimit
					? map(int(0, schemas.length - 1), Option.some)
					: constant(Option.none<number>())
		return {
			schemas,
			logins,
			migrations: source.draw(
				element<MigrationsForm>(["db", "./db/mig", "nested/dir/", "../up", "absolute"])
			),
			broken: connection === undefined && source.draw(boolean),
			rolePrefixBytes: prefixed ? source.draw(int(1, maxRolePrefixBytes)) : 0,
			connectionPrefix:
				connection?.prefix ??
				source.draw(element<ConnectionPrefix>(["none", "at the bound", "past the bound"])),
			atLimit: prefixed ? source.draw(atLimit) : Option.none(),
			fault
		}
	}

/**
 * The configurations a case draws: any sketch, and one aimed at each planted fault's kind and each situation of the
 * declared role prefix, so the cases that reach them are constructed, never left to a draw.
 */
export const sketchSpace: Steered<ConfigSketch, ConfigFeature> = steeredAt(sketchOf({}), {
	"not an object": sketchOf({ fault: faultGens["not an object"] }),
	"a plain object": sketchOf({ fault: faultGens["a plain object"] }),
	"an unknown setting": sketchOf({ fault: faultGens["an unknown setting"] }),
	"a setting a getter throws": sketchOf({ fault: faultGens["a setting a getter throws"] }),
	"a setting left out": sketchOf({ fault: faultGens["a setting left out"] }),
	"an export left out": sketchOf({ fault: faultGens["an export left out"] }),
	"an empty migrations path": sketchOf({ fault: faultGens["an empty migrations path"] }),
	"a rolePrefixBytes no bound": sketchOf({ fault: faultGens["a rolePrefixBytes no bound"] }),
	"a role past the limit under the prefix": sketchOf({
		fault: faultGens["a role past the limit under the prefix"]
	}),
	"no key": sketchOf({ fault: faultGens["no key"] }),
	"a key the rule refuses": sketchOf({ fault: faultGens["a key the rule refuses"] }),
	"a schema entry no schema value": sketchOf({
		fault: faultGens["a schema entry no schema value"]
	}),
	"a login over an unlisted schema": sketchOf({
		fault: faultGens["a login over an unlisted schema"]
	}),
	"a login over another version": sketchOf({ fault: faultGens["a login over another version"] }),
	"a login named as a role": sketchOf({ fault: faultGens["a login named as a role"] }),
	"a login listed twice": sketchOf({ fault: faultGens["a login listed twice"] }),
	"a login entry no login value": sketchOf({ fault: faultGens["a login entry no login value"] }),
	"a role at the limit under the prefix": sketchOf({
		connection: { prefix: "none", atLimit: true }
	}),
	"a connection prefix at the bound": sketchOf({
		connection: { prefix: "at the bound", atLimit: false }
	}),
	"a connection prefix past the bound": sketchOf({
		connection: { prefix: "past the bound", atLimit: false }
	})
})

/** The configuration file every case names, in a directory of the repository. */
export const configFile = `${repoRoot}app/grizzle.config.ts`

/** The migrations directory a form names, from the configuration file's directory. */
export const migrationsOf = (
	form: MigrationsForm
): { readonly given: string; readonly resolved: string } => {
	switch (form) {
		case "db":
			return { given: "db", resolved: `${repoRoot}app/db` }
		case "./db/mig":
			return { given: "./db/mig", resolved: `${repoRoot}app/db/mig` }
		case "nested/dir/":
			return { given: "nested/dir/", resolved: `${repoRoot}app/nested/dir` }
		case "../up":
			return { given: "../up", resolved: `${repoRoot}up` }
		case "absolute":
			return { given: `${repoRoot}elsewhere/db`, resolved: `${repoRoot}elsewhere/db` }
	}
}

/** The schema and login values of a configured schema. */
const built = (e: SchemaEntry) => shop(e.name, e.version, e.workload)

/** The installation key a configured schema is declared under: its name's letters, lowercased. */
export const keyOf = (e: SchemaEntry): string => Str.toLowerCase(e.name)

/** The installation key of a configured schema, which its logins' stems lead with, `<key>__<name>` (core/identity.ts
 * loginOf): every login and role of an installation is one namespace, so no level is part of it. */
const leadOf = (e: SchemaEntry): string => parsedKey(keyOf(e))

/**
 * The name of a login over `e` whose PostgreSQL role, `<prefix><key>__<name>`, takes 63 bytes under a prefix of
 * `prefixBytes` bytes, and `past` more: `q`s, its own conversion, so its stem's bytes are the arithmetic's.
 */
const nameUnderPrefix = (e: SchemaEntry, prefixBytes: number, past: number): string =>
	Str.repeat(maxIdentifierBytes - prefixBytes - 2 - utf8Length(leadOf(e)) - 2 + past)("q")

/**
 * A login over `e`, with one role of its own name, `role`, named to fill 63 bytes under the prefix, and `past` more
 * (nameUnderPrefix): the login's role is the longest of the two.
 */
const loginUnderPrefix = (e: SchemaEntry, prefixBytes: number, past: number, roleName: string) => {
	const v = built(e)
	return login(
		v.schema,
		nameUnderPrefix(e, prefixBytes, past),
		[role(v.schema, roleName, v.schema.relations, { writes: {}, contexts: [], scope: {} })],
		{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
	)
}

/** The stem of the login a sketch plants over `e` under its prefix, `past` bytes past the limit: what a refusal names. */
export const stemUnderPrefix = (s: ConfigSketch, of: number, past: number): string => {
	const e = defined(s.schemas[of], "the planted login's schema")
	return `${leadOf(e)}__${nameUnderPrefix(e, s.rolePrefixBytes, past)}`
}

/** The role prefix of the connection a sketch gives, its connection's prefixed role space's; none for the stems'. */
export const prefixOf = (s: ConfigSketch): Option.Option<string> => {
	switch (s.connectionPrefix) {
		case "none":
			return Option.none()
		case "at the bound":
			return s.rolePrefixBytes === 0
				? Option.none()
				: Option.some(Str.repeat(s.rolePrefixBytes)("p"))
		case "past the bound":
			return Option.some(Str.repeat(s.rolePrefixBytes + 1)("p"))
	}
}

/** `entry` inserted into `entries` at `at`, as a list a configuration file could hold. */
const inserted = (
	entries: ReadonlyArray<unknown>,
	at: number,
	entry: unknown
): ReadonlyArray<unknown> => [...Arr.take(entries, at), entry, ...Arr.drop(entries, at)]

/**
 * A configuration's value as a sketch builds it, through defineConfig, its fault planted as JavaScript would plant it
 * past defineConfig's type: a key set, deleted or replaced on the value it typed, or a value it never typed. A fault of
 * its schemas or logins is planted in what its installations' import answers, the module that exports them
 * (cli/installations.ts loadedWith), never in the configuration file, where neither is a setting.
 */
export const valueOf = (
	s: ConfigSketch
): { readonly value: unknown; readonly connection: GrizzleConfig["connection"] } => {
	const values = Arr.map(s.schemas, built)
	const at = (i: number) => defined(values[i], "a configured schema")
	/** The prefix as a JavaScript caller states it, one past the rule's bound among them, which the parse refuses. */
	const prefixed = Option.match(prefixOf(s), {
		onNone: () => offlineOwner,
		onSome: (prefix): typeof offlineOwner => ({
			...offlineOwner,
			roleSpace: { kind: "prefixed", prefix: trusted<RolePrefix>(prefix) }
		})
	})
	const connection = Effect.succeed<MigrationConnectionConfig>(
		s.broken ? { ...prefixed, transport: { ...prefixed.transport, port: 70000 } } : prefixed
	)
	/** Each installation's module as the sketch lists it: its schema, and its logins, its own server's where listed and
	 * the login planted at the limit where planted over it. */
	const modules: ReadonlyArray<InstallationModule> = Arr.map(s.schemas, (e, i) => ({
		schema: at(i).schema,
		logins: [
			...(Arr.contains(s.logins, i) ? [at(i).server] : []),
			...s.atLimit.pipe(
				Option.filter((planted) => planted === i),
				Option.toArray,
				Arr.map(() => loginUnderPrefix(e, s.rolePrefixBytes, 0, "steward"))
			)
		]
	}))
	const installationsOf = (): Record<string, () => Promise<InstallationModule>> =>
		Rec.fromEntries(
			Arr.map(s.schemas, (e, i) => {
				const m = defined(modules[i], "an installation's module")
				return [keyOf(e), () => Promise.resolve({ schema: m.schema, logins: m.logins })] as const
			})
		)
	const config = defineConfig({
		installations: installationsOf(),
		migrations: migrationsOf(s.migrations).given,
		rolePrefixBytes: s.rolePrefixBytes,
		planAdvice: "pinned",
		connection
	})
	/** The configuration whose installation `of` imports `exports`, a module of exports defineConfig never typed. */
	const answering = (
		of: number,
		exports: { readonly schema?: unknown; readonly logins?: unknown }
	) => {
		const installations: Record<string, () => Promise<unknown>> = installationsOf()
		installations[keyOf(defined(s.schemas[of], "the installation planted"))] = () =>
			Promise.resolve(exports)
		Reflect.set(config, "installations", installations)
		return { value: config, connection }
	}
	const moduleOf = (of: number) => defined(modules[of], "an installation's module")
	const appended = (of: number, login: unknown) =>
		answering(of, { schema: moduleOf(of).schema, logins: [...moduleOf(of).logins, login] })
	const insertedAt = (of: number, place: number, login: unknown) =>
		answering(of, {
			schema: moduleOf(of).schema,
			logins: inserted(moduleOf(of).logins, place, login)
		})
	const f = s.fault
	switch (f.kind) {
		case "none":
			return { value: config, connection }
		case "not an object":
			return {
				value: { undefined, "a list": [], "a text": "grizzle", "a number": 3 }[f.value],
				connection
			}
		case "a plain object":
			return { value: { ...config }, connection }
		case "an unknown setting":
			Reflect.set(config, f.setting, "db")
			return { value: config, connection }
		case "a setting a getter throws":
			Reflect.defineProperty(config, f.setting, {
				get: () => {
					throw new Error("a getter that throws")
				},
				enumerable: true,
				configurable: true
			})
			return { value: config, connection }
		case "a setting left out":
			Reflect.deleteProperty(config, f.setting)
			return { value: config, connection }
		case "an export left out":
			return answering(
				0,
				f.export === "schema" ? { logins: moduleOf(0).logins } : { schema: moduleOf(0).schema }
			)
		case "an empty migrations path":
			Reflect.set(config, "migrations", "")
			return { value: config, connection }
		case "a rolePrefixBytes no bound":
			Reflect.set(config, "rolePrefixBytes", malformedBound[f.value])
			return { value: config, connection }
		case "a role past the limit under the prefix": {
			const e = defined(s.schemas[f.of], "the schema of the planted login")
			return appended(f.of, loginUnderPrefix(e, s.rolePrefixBytes, 1, "examiner"))
		}
		case "no key":
			Reflect.set(config, "installations", {})
			return { value: config, connection }
		case "a key the rule refuses":
			Reflect.set(config, "installations", {
				[f.key]: () => Promise.resolve({ schema: moduleOf(0).schema, logins: [] })
			})
			return { value: config, connection }
		case "a schema entry no schema value": {
			const entry = { "a relation": at(0).Customer, "an object": {}, "a login": at(0).server }[
				f.entry
			]
			return answering(f.of, { schema: entry, logins: [] })
		}
		case "a login over an unlisted schema":
			return insertedAt(
				0,
				Math.min(f.at, moduleOf(0).logins.length),
				shop("CfgZ", 1, "none").server
			)
		case "a login over another version": {
			const e = defined(s.schemas[f.of], "the schema of another version")
			const other = built({ ...e, version: e.version === 1 ? 2 : 1 }).server
			return insertedAt(f.of, Math.min(f.at, moduleOf(f.of).logins.length), other)
		}
		case "a login named as a role": {
			const v = at(f.of)
			const named = login(
				v.schema,
				"Reader",
				[role(v.schema, "auditor", v.schema.relations, { writes: {}, contexts: [], scope: {} })],
				{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
			)
			return Arr.contains(s.logins, f.of)
				? appended(f.of, named)
				: answering(f.of, { schema: v.schema, logins: [...moduleOf(f.of).logins, v.server, named] })
		}
		case "a login listed twice":
			return Arr.contains(s.logins, f.of)
				? appended(f.of, at(f.of).server)
				: answering(f.of, {
						schema: at(f.of).schema,
						logins: [...moduleOf(f.of).logins, at(f.of).server, at(f.of).server]
					})
		case "a login entry no login value":
			return insertedAt(0, Math.min(f.at, moduleOf(0).logins.length), at(0).reader)
	}
}

/** How many logins installation `of`'s module lists before a planted login is appended: its own server's, made sure
 * of for the faults that need it, and the one planted at the limit. */
const loginsBefore = (s: ConfigSketch, of: number, needsServer: boolean): number =>
	(Arr.contains(s.logins, of) || needsServer ? 1 : 0) +
	s.atLimit.pipe(
		Option.toArray,
		Arr.filter((planted) => planted === of)
	).length

/** The refusal a planted fault must meet: its reason's tag, and the fault, the key and the login index it names. */
interface Expected {
	readonly tag: CliError["reason"]["_tag"]
	readonly fault: string
	readonly at: string
}

/** The place an entry refusal names: an installation's key, and a login's index in its module. */
const placeOf = (key: string, login: number | "schema"): string =>
	`${key}${login === "schema" ? "" : `.logins[${login}]`}`

export const expectedOf = (
	s: ConfigSketch,
	f: Exclude<ConfigFault, { readonly kind: "none" }>
): Expected => {
	const keyAt = (of: number) => keyOf(defined(s.schemas[of], "a configured schema"))
	const clamped = (of: number, at: number) => Math.min(at, loginsBefore(s, of, false))
	switch (f.kind) {
		case "not an object":
			return { tag: "ExportRefused", fault: "notAnObject", at: "" }
		case "a plain object":
			return { tag: "ExportRefused", fault: "notDefined", at: "" }
		case "an unknown setting":
			return { tag: "SettingRefused", fault: "unknown", at: "" }
		case "a setting a getter throws":
			return { tag: "ExportRefused", fault: "unreadable", at: "" }
		case "a setting left out":
			return {
				tag: "SettingRefused",
				fault: f.setting === "connection" ? "unconnected" : "malformed",
				at: ""
			}
		case "an export left out":
		case "an empty migrations path":
		case "a rolePrefixBytes no bound":
			return { tag: "SettingRefused", fault: "malformed", at: "" }
		case "no key":
			return { tag: "SettingRefused", fault: "keyless", at: "" }
		case "a key the rule refuses":
			return { tag: "SettingRefused", fault: "key", at: "" }
		case "a role past the limit under the prefix":
			return {
				tag: "LoginEntryRefused",
				fault: "roleTooLong",
				at: placeOf(keyAt(f.of), loginsBefore(s, f.of, false))
			}
		case "a schema entry no schema value":
			return { tag: "SchemaEntryRefused", fault: "notBuilt", at: placeOf(keyAt(f.of), "schema") }
		case "a login over an unlisted schema":
			return {
				tag: "LoginEntryRefused",
				fault: "unlisted",
				at: placeOf(keyAt(0), clamped(0, f.at))
			}
		case "a login over another version":
			return {
				tag: "LoginEntryRefused",
				fault: "otherVersion",
				at: placeOf(keyAt(f.of), clamped(f.of, f.at))
			}
		case "a login named as a role":
		case "a login listed twice":
			return {
				tag: "LoginEntryRefused",
				fault: "nameTaken",
				at: placeOf(keyAt(f.of), loginsBefore(s, f.of, true))
			}
		case "a login entry no login value":
			return {
				tag: "LoginEntryRefused",
				fault: "notBuilt",
				at: placeOf(keyAt(0), clamped(0, f.at))
			}
	}
}

/** What a refusal's reason names: its tag, its fault's kind and the entry's place, where it names them. */
export const namedBy = (e: CliError): Expected => {
	const reason = e.reason
	if (reason._tag === "ExportRefused") {
		return { tag: reason._tag, fault: reason.fault, at: "" }
	}
	if (reason._tag === "SettingRefused") {
		return { tag: reason._tag, fault: reason.fault.kind, at: "" }
	}
	if (reason._tag === "SchemaEntryRefused") {
		return { tag: reason._tag, fault: reason.fault.kind, at: placeOf(reason.key, "schema") }
	}
	if (reason._tag === "LoginEntryRefused") {
		return { tag: reason._tag, fault: reason.fault.kind, at: placeOf(reason.key, reason.index) }
	}
	return { tag: reason._tag, fault: "", at: "" }
}

/** A resolved installation as the model states it: its key, its top level's declared name, its directory and its
 * logins' indices in its module. */
export const resolvedSchemas = (c: LoadedConfig): ReadonlyArray<ModelSchema> =>
	Arr.map(c.schemas, (x) => ({
		key: x.key,
		declared: x.declared,
		directory: x.directory,
		logins: Arr.map(x.logins, (l) => l.index)
	}))

/** A configured installation as the model and the command line's reading of the configuration each state it. */
interface ModelSchema {
	readonly key: string
	readonly declared: string
	readonly directory: string
	readonly logins: ReadonlyArray<number>
}

export const modelSchemas = (s: ConfigSketch): ReadonlyArray<ModelSchema> => {
	const migrations = migrationsOf(s.migrations).resolved
	return Arr.map(s.schemas, (e, index) => {
		const count = loginsBefore(s, index, false)
		return {
			key: keyOf(e),
			declared: e.name,
			directory: `${migrations}/${keyOf(e)}`,
			logins: Array.from({ length: count }, (_, i) => i)
		}
	})
}

export type ConfigFeature =
	| ConfigFaultKind
	| "three schemas"
	| "a schema with no login listed"
	| "a broken connection kept"
	| "a role at the limit under the prefix"
	| "a connection prefix at the bound"
	| "a connection prefix past the bound"

/** How importing a configuration file fails: a throw at its top, a syntax error, an import of a module that does
 * not exist, or a rejected top-level await. */
type ImportFailure = "a throw" | "a syntax error" | "a missing import" | "a rejected await"

/** What a configuration module exports: values under names of their own, and a default value, if any. */
interface Exports {
	readonly named: ReadonlyArray<string>
	readonly default: Option.Option<string>
}

/**
 * A configuration file as the bin's loading meets it: none named by the command line, named but absent, one whose
 * import fails before its exports, or one that loads. No drawn file is a configuration grizzle runs: none lists a
 * schema value, so every one that loads is refused by its configuration; a valid file's run through the bin is the
 * network tier's (test/pg/cli/cli.test.ts).
 */
type Loading =
	| { readonly kind: "no file named" }
	| { readonly kind: "a file that does not exist" }
	| {
			readonly kind: "a file whose import fails"
			readonly failure: ImportFailure
			readonly exports: Exports
	  }
	| { readonly kind: "a file that loads"; readonly exports: Exports }

/** An object's text of up to three entries, each a configuration's setting or an unknown one, its value `inner`'s. */
const objectTextGen = (inner: Gen<string>): Gen<string> => {
	const setting = weighted<string>([
		[4, element(configSettings)],
		[1, constant("poolSize")]
	])
	const entry: Gen<string> = (source) => `${source.draw(setting)}: ${source.draw(inner)}`
	return map(array(entry, { min: 0, max: 3 }), (entries) => `{ ${Arr.join(entries, ", ")} }`)
}

/** A value's text as a module writes it: a number, a text, null, undefined, a boolean, a function, or, `depth` deep, a
 * list, an object of the configuration's settings and an unknown one, or defineConfig's call on one. */
const valueTextGen = (depth: number): Gen<string> => {
	const scalars: Arr.NonEmptyReadonlyArray<Weighted<string>> = [
		[2, map(int(-2, 2), String)],
		[1, map(string(characterOf(["a", "b"]), { min: 0, max: 2 }), (text) => `"${text}"`)],
		[1, constant("null")],
		[1, constant("undefined")],
		[1, map(boolean, String)],
		[1, constant("() => 0")]
	]
	if (depth === 0) {
		return weighted(scalars)
	}
	const inner = valueTextGen(depth - 1)
	const objectText = objectTextGen(inner)
	return weighted([
		...scalars,
		[2, map(array(inner, { min: 0, max: 2 }), (items) => `[${Arr.join(items, ", ")}]`)],
		[3, objectText],
		[3, map(objectText, (o) => `g.defineConfig(${o})`)]
	])
}

/** A module's exports: up to two named values, and the default `defaults` draws. */
const exportsOf =
	(defaults: Gen<Option.Option<string>>): Gen<Exports> =>
	(source) => ({
		named: source.draw(array(valueTextGen(2), { min: 0, max: 2 })),
		default: source.draw(defaults)
	})

/** A module's exports: up to two named values, and a default one or none. */
const exportsGen: Gen<Exports> = exportsOf(option(valueTextGen(2)))

/** A file whose import fails by the failure `failure` draws. */
const importFailsGen =
	(failure: Gen<ImportFailure>): Gen<Loading> =>
	(source) => ({
		kind: "a file whose import fails",
		failure: source.draw(failure),
		exports: source.draw(exportsGen)
	})

/** A file that loads, its exports `exports` draws. */
const loadsGen =
	(exports: Gen<Exports>): Gen<Loading> =>
	(source) => ({ kind: "a file that loads", exports: source.draw(exports) })

const noFileGen = constant<Loading>({ kind: "no file named" })

const absentGen = constant<Loading>({ kind: "a file that does not exist" })

const failureGen = weighted<ImportFailure>([
	[1, constant("a throw")],
	[1, constant("a syntax error")],
	[1, constant("a missing import")],
	[1, constant("a rejected await")]
])

const loadingGen: Gen<Loading> = weighted<Loading>([
	[1, noFileGen],
	[1, absentGen],
	[2, importFailsGen(failureGen)],
	[4, loadsGen(exportsGen)]
])

const defineImport = `import * as g from "@bjornpagen/grizzle"\n`

/** The statement that makes a module's import fail. */
const failureText = (failure: ImportFailure): string => {
	switch (failure) {
		case "a throw":
			return `throw new Error("broken config")\n`
		case "a syntax error":
			return "export const = 1\n"
		case "a missing import":
			return `import "./nowhere.ts"\n`
		case "a rejected await":
			return `await Promise.reject(new Error("broken config"))\n`
	}
}

/** A module's text: its import of defineConfig, its exports, and the statement its import fails at, first. */
const moduleText = (exports: Exports, failure: Option.Option<ImportFailure>): string =>
	Arr.join(
		[
			defineImport,
			...Option.match(failure, { onNone: () => [], onSome: (f) => [failureText(f)] }),
			...Arr.map(exports.named, (value, at) => `export const named${at} = ${value}\n`),
			...Option.match(exports.default, {
				onNone: () => [],
				onSome: (v) => [`export default ${v}\n`]
			})
		],
		""
	)

/** Writes the configuration file a loading names into `ws`, none where the file does not exist. */
export const loadingFile = (ws: string, loading: Loading) => {
	switch (loading.kind) {
		case "no file named":
		case "a file that does not exist":
			return Effect.void
		case "a file whose import fails":
			return writeConfigText(ws, moduleText(loading.exports, Option.some(loading.failure)))
		case "a file that loads":
			return writeConfigText(ws, moduleText(loading.exports, Option.none()))
	}
}

/** The exit status run.ts documents for a loading: 2 for a usage error, a command line naming no file; 1 for a refusal. */
export const statusOf = (loading: Loading): 1 | 2 => (loading.kind === "no file named" ? 2 : 1)

export type LoadingFeature =
	| Loading["kind"]
	| ImportFailure
	| "no default export"
	| "a default built by defineConfig"
	| "a default defineConfig did not build"

/** What a loading reached. */
export const loadingNotes = (loading: Loading): ReadonlyArray<LoadingFeature> => {
	switch (loading.kind) {
		case "no file named":
		case "a file that does not exist":
			return [loading.kind]
		case "a file whose import fails":
			return [loading.kind, loading.failure]
		case "a file that loads":
			return [
				loading.kind,
				Option.match(loading.exports.default, {
					onNone: (): LoadingFeature => "no default export",
					onSome: (v): LoadingFeature =>
						Str.startsWith("g.defineConfig(")(v)
							? "a default built by defineConfig"
							: "a default defineConfig did not build"
				})
			]
	}
}

/**
 * The loadings a case runs: a drawn one, or, for a witness while a situation is pending, one constructed to reach it:
 * each kind of loading, each way an import fails, and a loaded module with no default, a default defineConfig built,
 * and one it did not.
 */
export const loadingSpace = aimed(loadingGen, {
	"no file named": noFileGen,
	"a file that does not exist": absentGen,
	"a file whose import fails": importFailsGen(failureGen),
	"a file that loads": loadsGen(exportsGen),
	"a throw": importFailsGen(constant("a throw")),
	"a syntax error": importFailsGen(constant("a syntax error")),
	"a missing import": importFailsGen(constant("a missing import")),
	"a rejected await": importFailsGen(constant("a rejected await")),
	"no default export": loadsGen(exportsOf(constant(Option.none()))),
	"a default built by defineConfig": loadsGen(
		exportsOf(map(objectTextGen(valueTextGen(1)), (o) => Option.some(`g.defineConfig(${o})`)))
	),
	"a default defineConfig did not build": loadsGen(
		exportsOf(map(objectTextGen(valueTextGen(1)), Option.some))
	)
})

/** A fault injected into a drawn line of the grammar. */
/**
 * A fault injected into a line of the grammar, and for a witness while one of migrate's own is pending, that fault on a
 * migrate line: migrate is one plain command of nine, and half the lines are generate's, so a floor of seventy-five
 * cases meets one of its two faults about once.
 */
export const faultGen: Steered<Fault, FaultKind> = steeredAtList(
	(source) => source.draw(faultsOf(source.draw(spelledGen))),
	Arr.map(
		["noLockWait", "badLockWait"] as const,
		(kind) =>
			[
				kind,
				(source) =>
					source.draw(lockWaitFaultOf(kind, source.draw(spelledOf(plainLineGen("migrate"))).units))
			] as const
	)
)
