import { Array as Arr, Option, Result, String as Str } from "effect"
import {
	ArgumentsRefused,
	type CliError,
	type CommandName,
	cliError,
	commandFlags,
	commandNames,
	MigrationNameRefused,
	type RepeatedFlag,
	type SwitchFlag,
	type ValuedFlag
} from "#cli/errors.ts"
import { DeclarationRefused, parseDeclarations } from "#cli/renames.ts"
import { helpAsked } from "#cli/usage.ts"
import { noDeclarations, parseMigrationName } from "#compiler/plan/migrate.ts"
import type { Declarations, FolderNaming, MigrationName } from "#compiler/plan/migration.ts"

/**
 * The command line of the `grizzle` bin.
 *
 * Exactly these commands exist, each over the configuration file its one argument names:
 *
 *     grizzle generate <config> [--name <name>] [--schema <schema>] [--rename <old>=<new>]… [--drop <old>]…
 *         [--writes <Relation>(<field>, …)]… [--phases]
 *     grizzle generate <config> --custom --name <name> [--schema <schema>] [--phases]
 *     grizzle draft-key <config> [generate's flags]
 *     grizzle check <config> [--phases]
 *     grizzle migrate <config> [--schema <schema>]
 *     grizzle drift <config> [--schema <schema>]
 *     grizzle names <config> [--schema <schema>]
 *     grizzle roles <config> [--schema <schema>]
 *     grizzle uninstall <config> [--schema <schema>]
 *
 * `<config>` is the configuration file, absolute or relative to the directory grizzle runs in; no command reads one it
 * does not name. `--name` names the migration folder, parsed here into a MigrationName, so a name of no folder name's
 * shape is refused here and never reaches the compiler (folder.ts parseMigrationName): without it a drafted folder is
 * named after its change, and a custom one needs it.
 * `--schema` chooses one configured schema, by its declared name or its PostgreSQL schema identifier; it is accepted
 * only when the configuration declares several, and `--custom` and a declaration need it there (generate.ts). For the
 * commands over the committed files it chooses one installation the migrations directory commits, by the same rule
 * (committed.ts namedAmong), and uninstall, which drops one installation, needs it where the directory commits several
 * (migrate.ts chosenInstallations).
 * `--rename <old>=<new>` and `--drop <old>`, each given once per name, declare the draft's renames and drops, and
 * `--writes <Relation>(<field>, …)`, once per relation, the fields the data steps a reviewer writes in its Structure
 * rewrite in place, each read here (renames.ts), so a declaration its text shows wrong never reaches the compiler; a
 * custom migration drafts nothing and takes none. `--phases` reports each phase of the run on stderr as it starts and ends, with the process's
 * readings (phases.ts), and changes nothing else the command writes or prints. Flags follow drizzle's spelling, as
 * `--flag value` or `--flag=value`, anywhere after the command, and only generate and draft-key, which takes exactly
 * generate's, take any but `--phases`, which check takes too, and `--schema`, which the commands over the committed files
 * take alone. `--help` (or `-h`, anywhere, or no argument) prints the
 * usage. Anything else is a usage error.
 *
 * What generate makes: the next migration drafted from the schemas' change, named `--name` or after the change, under
 * the renames, drops and data steps' writes `--rename`, `--drop` and `--writes` declare; or an empty custom folder for
 * data steps, named `--name`, which drafts nothing and so declares nothing.
 */
export type GenerateMode =
	| { readonly kind: "draft"; readonly naming: FolderNaming; readonly declared: Declarations }
	| { readonly kind: "custom"; readonly name: MigrationName }

/**
 * What generate's flags ask it to draft, but `--phases`: what it makes, with what a draft declares, and the schema it
 * drafts; `grizzle draft-key` takes the same flags, and digests the inputs of the draft they ask for (draft-inputs.ts).
 */
export interface DraftRequest {
	readonly mode: GenerateMode
	/** `--schema`: the configured schema it names, or every one (SchemaChoice). */
	readonly schema: SchemaChoice
}

/**
 * Which installations `--schema` chooses: every one, where it is not given; or the one it names, by its declared name
 * or its PostgreSQL schema identifier.
 */
export type SchemaChoice =
	| { readonly kind: "every" }
	| { readonly kind: "named"; readonly name: string }

/**
 * A command that compiles the configuration's installations, its kind the command's own name (errors.ts CommandName):
 * `grizzle generate`, `grizzle draft-key` and `grizzle check`.
 */
export type CompileCommand =
	| ({ readonly kind: "generate" } & DraftRequest)
	| ({ readonly kind: "draft-key" } & DraftRequest)
	| { readonly kind: "check" }

/**
 * A command over the committed files alone: `grizzle names`, and the commands that connect, `grizzle migrate`,
 * `grizzle drift`, `grizzle roles` and `grizzle uninstall`, with the installation `--schema` names, or none.
 */
export type DeployCommand = {
	readonly kind: Exclude<CommandName, CompileCommand["kind"]>
	/** `--schema`: the committed installation it names, or every one (SchemaChoice). */
	readonly schema: SchemaChoice
}

/**
 * A command line: the usage; a command that compiles, over the configuration file it names, as given, and whether its
 * phases are reported (`--phases`, which only these take); or a command over the committed files alone, which reports
 * none.
 */
export type CommandLine =
	| { readonly kind: "help" }
	| {
			readonly kind: "compile"
			readonly config: string
			readonly command: CompileCommand
			readonly phases: boolean
	  }
	| { readonly kind: "deploy"; readonly config: string; readonly command: DeployCommand }

/** The refusal of a command line that does not parse, for `fault`. */
const malformed = (fault: ArgumentsRefused["fault"]): Result.Result<never, CliError> =>
	new ArgumentsRefused({ fault }).pipe(cliError, Result.fail)

/** The commands that draft, by generate's flags: generate, and draft-key, which digests its draft's inputs. */
type DraftingCommand = Extract<CommandName, "generate" | "draft-key">

/** A valued flag as a command line gives it, once: the flag and its value. */
interface GivenValue {
	readonly flag: ValuedFlag
	readonly value: string
}

/**
 * A command's arguments as they read: its configuration file, and each of generate's flags as given: whether a switch
 * is, the valued flags given, each once, with its value, and a repeated flag's values in the order given, none when it
 * is not. A flag the command does not take is refused where it stands (scan), so it reads as not given.
 */
interface Scanned {
	readonly config: string
	readonly switches: { readonly [F in SwitchFlag]: boolean }
	readonly valued: ReadonlyArray<GivenValue>
	readonly repeated: { readonly [F in RepeatedFlag]: ReadonlyArray<string> }
}

/** The value a scan gives `flag`, where it gives one. */
const givenValue = (scanned: Scanned, flag: ValuedFlag): Option.Option<string> =>
	Option.map(
		Arr.findFirst(scanned.valued, (given) => given.flag === flag),
		(given) => given.value
	)

/** The installations a scan's `--schema` chooses (SchemaChoice). */
const schemaChoice = (scanned: Scanned): SchemaChoice =>
	Option.match(givenValue(scanned, "schema"), {
		onNone: () => ({ kind: "every" }),
		onSome: (name) => ({ kind: "named", name })
	})

/**
 * The arguments after `command`, which takes its flags (errors.ts commandFlags): exactly one configuration file, each
 * switch and valued flag at most once, and a repeated flag as often as it is given.
 */
const scan = (
	command: CommandName,
	rest: ReadonlyArray<string>
): Result.Result<Scanned, CliError> => {
	const flags = commandFlags[command]
	let config = Option.none<string>()
	const switches: { [F in SwitchFlag]: boolean } = { custom: false, phases: false }
	const givenValues: Array<GivenValue> = []
	const repeated: { [F in RepeatedFlag]: Array<string> } = { rename: [], drop: [], writes: [] }
	for (let i = 0; i < rest.length; i++) {
		const arg = rest[i]
		if (arg === undefined) {
			break
		}
		if (!Str.startsWith("-")(arg)) {
			if (Option.isSome(config)) {
				return malformed({ kind: "unexpectedArgument", command, argument: arg })
			}
			if (arg.length === 0) {
				return malformed({ kind: "noConfig", command })
			}
			config = Option.some(arg)
			continue
		}
		const switched = Arr.findFirst(flags.switches, (f) => arg === `--${f}`)
		if (Option.isSome(switched)) {
			if (switches[switched.value]) {
				return malformed({ kind: "repeatedFlag", flag: switched.value })
			}
			switches[switched.value] = true
			continue
		}
		const again = Arr.findFirst(
			flags.repeated,
			(f) => arg === `--${f}` || Str.startsWith(`--${f}=`)(arg)
		)
		if (Option.isSome(again)) {
			const flag = again.value
			const value = arg === `--${flag}` ? rest[++i] : Str.slice(`--${flag}=`.length)(arg)
			if (value === undefined || value.length === 0 || Str.startsWith("-")(value)) {
				return malformed({ kind: "flagWithoutValue", flag })
			}
			repeated[flag].push(value)
			continue
		}
		const valued = Arr.findFirst(
			flags.valued,
			(f) => arg === `--${f}` || Str.startsWith(`--${f}=`)(arg)
		)
		if (Option.isNone(valued)) {
			return malformed({ kind: "unknownOption", command, option: arg })
		}
		const flag = valued.value
		if (Arr.some(givenValues, (given) => given.flag === flag)) {
			return malformed({ kind: "repeatedFlag", flag })
		}
		const value = arg === `--${flag}` ? rest[++i] : Str.slice(`--${flag}=`.length)(arg)
		if (value === undefined || value.length === 0 || Str.startsWith("-")(value)) {
			return malformed({ kind: "flagWithoutValue", flag })
		}
		givenValues.push({ flag, value })
	}
	return Option.match(config, {
		onNone: () => malformed({ kind: "noConfig", command }),
		onSome: (file) => Result.succeed({ config: file, switches, valued: givenValues, repeated })
	})
}

/** Whether a scan gives any declaration, `--rename`, `--drop` or `--writes`, which only a draft takes. */
const declares = (scanned: Scanned): boolean =>
	Arr.some(["rename", "drop", "writes"] as const, (flag) => scanned.repeated[flag].length > 0)

/**
 * The declarations `--rename`, `--drop` and `--writes` give a draft, read (renames.ts parseDeclarations): none when none
 * is given.
 */
const declaredOf = (scanned: Scanned): Result.Result<Declarations, CliError> => {
	const { rename: renames, drop: drops, writes } = scanned.repeated
	return declares(scanned)
		? Result.mapError(parseDeclarations(renames, drops, writes), cliError)
		: Result.succeed(noDeclarations)
}

/**
 * What generate makes, by `--custom` and `--name`: a draft named after its change or by a name of a folder name's
 * shape, under its declarations (declaredOf); or a custom folder named by one, which declares nothing. Refused: a name
 * of no folder name's shape, a custom folder without a name, and a declaration beside `--custom`, whose folder drafts
 * nothing.
 */
const modeOf = (scanned: Scanned): Result.Result<GenerateMode, CliError> =>
	Result.flatMap(nameOf(scanned), (name): Result.Result<GenerateMode, CliError> => {
		if (!scanned.switches.custom) {
			const naming: FolderNaming = Option.match(name, {
				onNone: () => ({ kind: "derived" }),
				onSome: (parsed) => ({ kind: "named", name: parsed })
			})
			return Result.map(declaredOf(scanned), (declared): GenerateMode => ({
				kind: "draft",
				naming,
				declared
			}))
		}
		if (Option.isNone(name)) {
			return malformed({ kind: "unnamedCustom" })
		}
		return declares(scanned)
			? new DeclarationRefused({ fault: { kind: "custom" } }).pipe(cliError, Result.fail)
			: Result.succeed({ kind: "custom", name: name.value })
	})

/** `--name`, read as a folder's name (folder.ts parseMigrationName), or none; refused where it is of no such shape. */
const nameOf = (scanned: Scanned): Result.Result<Option.Option<MigrationName>, CliError> =>
	Option.match(givenValue(scanned, "name"), {
		onNone: () => Result.succeed(Option.none()),
		onSome: (name) => {
			const parsed = parseMigrationName(name)
			return parsed === undefined
				? new MigrationNameRefused({ migration: name }).pipe(cliError, Result.fail)
				: Result.succeed(Option.some(parsed))
		}
	})

/** A command that drafts, generate or draft-key, over the request generate's flags make (DraftRequest). */
const parseDrafting = (
	command: DraftingCommand,
	rest: ReadonlyArray<string>
): Result.Result<CommandLine, CliError> =>
	Result.flatMap(scan(command, rest), (scanned) =>
		Result.map(modeOf(scanned), (mode): CommandLine => ({
			kind: "compile",
			config: scanned.config,
			command: { kind: command, mode, schema: schemaChoice(scanned) },
			phases: scanned.switches.phases
		}))
	)

/** `grizzle check`, which compiles, over its configuration alone, with `--phases` where it is given. */
const parseCheck = (rest: ReadonlyArray<string>): Result.Result<CommandLine, CliError> =>
	Result.map(scan("check", rest), (scanned): CommandLine => ({
		kind: "compile",
		config: scanned.config,
		command: { kind: "check" },
		phases: scanned.switches.phases
	}))

/** A command over the committed files alone, which takes `--schema` alone (errors.ts commandFlags). */
const parseDeploy = (
	command: DeployCommand["kind"],
	rest: ReadonlyArray<string>
): Result.Result<CommandLine, CliError> =>
	Result.map(scan(command, rest), (scanned): CommandLine => ({
		kind: "deploy",
		config: scanned.config,
		command: { kind: command, schema: schemaChoice(scanned) }
	}))

/** How each command's arguments read, keyed by the command, so every command is read, and one way. */
const parsers: {
	readonly [C in CommandName]: (rest: ReadonlyArray<string>) => Result.Result<CommandLine, CliError>
} = {
	generate: (rest) => parseDrafting("generate", rest),
	"draft-key": (rest) => parseDrafting("draft-key", rest),
	check: parseCheck,
	migrate: (rest) => parseDeploy("migrate", rest),
	drift: (rest) => parseDeploy("drift", rest),
	names: (rest) => parseDeploy("names", rest),
	roles: (rest) => parseDeploy("roles", rest),
	uninstall: (rest) => parseDeploy("uninstall", rest)
}

/**
 * A command line, read: the usage, or its first word read as one of the commands (errors.ts commandNames) and the rest
 * as that command's arguments.
 */
export const parseArgs = (argv: ReadonlyArray<string>): Result.Result<CommandLine, CliError> => {
	const [word, ...rest] = argv
	if (word === undefined || helpAsked(argv)) {
		return Result.succeed({ kind: "help" })
	}
	return Option.match(
		Arr.findFirst(commandNames, (name) => name === word),
		{
			onNone: () => malformed({ kind: "unknownCommand", command: word }),
			onSome: (command) => parsers[command](rest)
		}
	)
}
