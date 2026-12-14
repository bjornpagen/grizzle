import { isAsciiDigits } from "@bjornpagen/grizzle-text/text"
import { Array as Arr, Option, Result, String as Str } from "effect"
import { toResult } from "#adapter/engine.ts"
import type { LockWait, Ready } from "#adapter/migrate/apply.ts"
import type { StatedFormerSpace } from "#adapter/migrate/former-roles.ts"
import {
	ArgumentsRefused,
	type CliError,
	type CommandName,
	cliError,
	type DraftingCommand,
	commandFlags,
	commandNames,
	formerRolePrefixFlag,
	readyFlag,
	lockWaitFlag,
	MigrationNameRefused,
	type RepeatedFlag,
	type SwitchFlag,
	type ValuedFlag
} from "#cli/errors.ts"
import { DeclarationRefused, parseDeclarations } from "#cli/renames.ts"
import { helpAsked } from "#cli/usage.ts"
import { noDeclarations, parseMigrationName, prefixedSpaceOf } from "#compiler/plan/migrate.ts"
import type { Declarations, FolderNaming, MigrationName } from "#compiler/plan/migration.ts"

/**
 * The command line of the `grizzle` bin.
 *
 * Exactly these commands exist, each over the configuration file its one argument names:
 *
 *     grizzle generate <config> [--name <name>] [--installation <key>] [--rename <old>=<new>]… [--drop <old>]…
 *         [--writes <Relation>(<field>, …)]… [--phases]
 *     grizzle generate <config> --custom --name <name> [--installation <key>] [--phases]
 *     grizzle draft-key <config> [generate's flags]
 *     grizzle check <config> [--phases]
 *     grizzle migrate <config> --lock-wait <seconds> [--installation <key>] [--former-role-prefix <prefix>]
 *         [--ready line|file:<path>]
 *     grizzle drift <config> [--installation <key>]
 *     grizzle vacuum-analyze <config> [--installation <key>]
 *     grizzle reindex <config> [--installation <key>]
 *     grizzle names <config> [--installation <key>]
 *     grizzle roles <config> [--installation <key>]
 *     grizzle uninstall <config> [--installation <key>]
 *
 * `<config>` is the configuration file, absolute or relative to the directory grizzle runs in; no command reads one it
 * does not name. `--name` names the migration folder, parsed here into a MigrationName, so a name of no folder name's
 * shape is refused here and never reaches the compiler (folder.ts parseMigrationName): without it a drafted folder is
 * named after its change, and a custom one needs it.
 * `--installation` chooses one configured installation, by its key; it is accepted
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
 * generate's, take any but `--phases`, which check takes too, and `--installation`, which the commands over the committed files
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
	/** `--installation`: the configured installation it names by its key, or every one (InstallationChoice). */
	readonly installation: InstallationChoice
}

/**
 * Which installations `--installation` chooses: every one, where it is not given; or the one it names, by its key
 * (core/identity.ts InstallationKey).
 */
export type InstallationChoice =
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
 * `grizzle drift`, `grizzle vacuum-analyze`, `grizzle reindex`, `grizzle roles` and `grizzle uninstall`, with the
 * installation `--installation` names, or none.
 */
export type DeployCommand =
	| {
			readonly kind: Exclude<CommandName, CompileCommand["kind"] | "migrate" | "plan">
			/** `--installation`: the committed installation it names by its key, or every one (InstallationChoice). */
			readonly installation: InstallationChoice
	  }
	| {
			readonly kind: "migrate"
			readonly installation: InstallationChoice
			/** `--lock-wait <seconds>`: how long the run waits for a folder's locks taken at once (apply.ts LockWait). */
			readonly lockWait: LockWait
			/**
			 * `--former-role-prefix <prefix>`: the role space the crossing's former roles stand under, stated, or
			 * unstated where it is not given (adapter/migrate/former-roles.ts StatedFormerSpace), never a default.
			 */
			readonly formerRoles: StatedFormerSpace
			/**
			 * `--ready line|file:<path>`: where the run says its installation is ready (adapter/migrate/apply.ts Ready),
			 * `immediate` where it is not given, stated here once.
			 */
			readonly ready: Ready
	  }
	| {
			readonly kind: "plan"
			readonly installation: InstallationChoice
			/**
			 * `--former-role-prefix <prefix>`: the space the crossing's former roles stand under, as migrate takes it, so
			 * plan binds exactly the roles the crossing migrate runs would bind.
			 */
			readonly formerRoles: StatedFormerSpace
	  }

/** A command that connects, whose refusal by the database its report names: every command over the committed files but
 * `grizzle names`, which lists them. */
export type ConnectingCommand = Exclude<DeployCommand["kind"], "names">

/**
 * Whether a command that compiles reports its phases on stderr as each starts and ends (`--phases`, phases.ts):
 * `reported`, or `silent`, which reports none.
 */
export type PhaseReport = "silent" | "reported"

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
			readonly phases: PhaseReport
	  }
	| { readonly kind: "deploy"; readonly config: string; readonly command: DeployCommand }

/** The refusal of a command line that does not parse, for `fault`. */
const malformed = (fault: ArgumentsRefused["fault"]): Result.Result<never, CliError> =>
	new ArgumentsRefused({ fault }).pipe(cliError, Result.fail)

/**
 * A flag as a command line gives it, in the order given: a switch, or a flag with its value, which a valued flag takes
 * once and a repeated flag each time it is given.
 */
type Given =
	| { readonly kind: "switch"; readonly flag: SwitchFlag }
	| { readonly kind: "valued"; readonly flag: ValuedFlag; readonly value: string }
	| { readonly kind: "repeated"; readonly flag: RepeatedFlag; readonly value: string }

/**
 * A command's arguments as they read: its configuration file, and each flag it takes as given, in order; a flag the
 * command does not take is refused where it stands (scan), so every one given is the command's. What no flag gives is
 * no entry: each parser reads the arguments into its own variants (modeOf, phasesOf), whose arms name what a flag's
 * absence means.
 */
interface Scanned {
	readonly config: string
	readonly given: ReadonlyArray<Given>
}

/**
 * A flag's value as the command line spells it at `rest[i]`, `arg`: attached (`--flag=value`), the text after its `=`,
 * unless it is empty, handed as it is to the flag's own reader, which says what is wrong with it, a leading `-` among
 * what it reads; or separated (`--flag value`), the next argument, which is the flag's value unless it is none or
 * another flag. Its value and the index of its last argument, or none.
 */
const valueAt = (
	rest: ReadonlyArray<string>,
	i: number,
	arg: string,
	flag: string
): Result.Result<readonly [string, number], "none"> => {
	if (arg !== `--${flag}`) {
		const attached = Str.slice(`--${flag}=`.length)(arg)
		return attached.length === 0 ? Result.fail("none") : Result.succeed([attached, i])
	}
	const next = rest[i + 1]
	return next === undefined || Str.startsWith("-")(next)
		? Result.fail("none")
		: Result.succeed([next, i + 1])
}

/**
 * The arguments after `command`, which takes its flags (errors.ts commandFlags): exactly one configuration file, each
 * switch and valued flag at most once, and a repeated flag as often as it is given.
 */
const scan = (
	command: CommandName,
	rest: ReadonlyArray<string>
): Result.Result<Scanned, CliError> => {
	const flags = commandFlags[command]
	const configs: Array<string> = []
	const given: Array<Given> = []
	const once = (flag: SwitchFlag | ValuedFlag): boolean =>
		Arr.some(given, (g) => g.kind !== "repeated" && g.flag === flag)
	for (let i = 0; i < rest.length; i++) {
		const arg = rest[i]
		if (arg === undefined) {
			break
		}
		if (!Str.startsWith("-")(arg)) {
			if (configs.length > 0) {
				return malformed({ kind: "unexpectedArgument", command, argument: arg })
			}
			if (arg.length === 0) {
				return malformed({ kind: "noConfig", command })
			}
			configs.push(arg)
			continue
		}
		const spells = (f: string) => arg === `--${f}` || Str.startsWith(`--${f}=`)(arg)
		const switched = Arr.findFirst(flags.switches, (f) => arg === `--${f}`)
		if (Option.isSome(switched)) {
			if (once(switched.value)) {
				return malformed({ kind: "repeatedFlag", flag: switched.value })
			}
			given.push({ kind: "switch", flag: switched.value })
			continue
		}
		const again = Arr.findFirst(flags.repeated, spells)
		if (Option.isSome(again)) {
			const flag = again.value
			const read = valueAt(rest, i, arg, flag)
			if (Result.isFailure(read)) {
				return malformed({ kind: "flagWithoutValue", flag })
			}
			const [value, last] = read.success
			given.push({ kind: "repeated", flag, value })
			i = last
			continue
		}
		const valued = Arr.findFirst(flags.valued, spells)
		if (Option.isNone(valued)) {
			return malformed({ kind: "unknownOption", command, option: arg })
		}
		const flag = valued.value
		if (once(flag)) {
			return malformed({ kind: "repeatedFlag", flag })
		}
		const read = valueAt(rest, i, arg, flag)
		if (Result.isFailure(read)) {
			return malformed({ kind: "flagWithoutValue", flag })
		}
		const [value, last] = read.success
		given.push({ kind: "valued", flag, value })
		i = last
	}
	return Arr.match(configs, {
		onEmpty: () => malformed({ kind: "noConfig", command }),
		onNonEmpty: ([config]) => Result.succeed({ config, given })
	})
}

/** The values a repeated flag was given, in order. */
const valuesOf = (scanned: Scanned, flag: RepeatedFlag): ReadonlyArray<string> =>
	Arr.flatMap(scanned.given, (g) => (g.kind === "repeated" && g.flag === flag ? [g.value] : []))

/** Whether the command line gives a switch. */
const switchedOn = (scanned: Scanned, flag: SwitchFlag): boolean =>
	Arr.some(scanned.given, (g) => g.kind === "switch" && g.flag === flag)

/** Whether a command's phases are reported: `--phases` given, or not (PhaseReport). */
const phasesOf = (scanned: Scanned): PhaseReport =>
	switchedOn(scanned, "phases") ? "reported" : "silent"

/** The installations a scan's `--installation` chooses (InstallationChoice): the one it names, or every one where none is
 * given. */
const installationChoice = (scanned: Scanned): InstallationChoice =>
	Option.match(
		Arr.findFirst(scanned.given, (g) =>
			g.kind === "valued" && g.flag === "installation" ? Option.some(g.value) : Option.none()
		),
		{
			onNone: (): InstallationChoice => ({ kind: "every" }),
			onSome: (name): InstallationChoice => ({ kind: "named", name })
		}
	)

/** Whether a scan gives any declaration, `--rename`, `--drop` or `--writes`, which only a draft takes. */
const declares = (scanned: Scanned): boolean =>
	Arr.some(scanned.given, (g) => g.kind === "repeated")

/**
 * The declarations `--rename`, `--drop` and `--writes` give a draft, read (renames.ts parseDeclarations): none when none
 * is given.
 */
const declaredOf = (scanned: Scanned): Result.Result<Declarations, CliError> =>
	declares(scanned)
		? Result.mapError(
				parseDeclarations(
					valuesOf(scanned, "rename"),
					valuesOf(scanned, "drop"),
					valuesOf(scanned, "writes")
				),
				cliError
			)
		: Result.succeed(noDeclarations)

/** `--name`, read as a folder's name (folder.ts parseMigrationName), or its refusal where it is of no such shape. */
const migrationNameOf = (name: string): Result.Result<MigrationName, CliError> => {
	const parsed = parseMigrationName(name)
	return parsed === undefined
		? new MigrationNameRefused({ migration: name }).pipe(cliError, Result.fail)
		: Result.succeed(parsed)
}

/**
 * What generate makes, by `--custom` and `--name`: a draft named after its change, the folder no `--name` names, or by
 * a name of a folder name's shape, under its declarations (declaredOf); or a custom folder named by one, which declares
 * nothing. Refused: a name of no folder name's shape, a custom folder without a name, and a declaration beside
 * `--custom`, whose folder drafts nothing.
 */
const modeOf = (
	command: DraftingCommand,
	scanned: Scanned
): Result.Result<GenerateMode, CliError> => {
	const names = Arr.flatMap(scanned.given, (g) =>
		g.kind === "valued" && g.flag === "name" ? [g.value] : []
	)
	if (!switchedOn(scanned, "custom")) {
		return Result.flatMap(
			Arr.match(names, {
				onEmpty: (): Result.Result<FolderNaming, CliError> => Result.succeed({ kind: "derived" }),
				onNonEmpty: ([name]) =>
					Result.map(migrationNameOf(name), (parsed): FolderNaming => ({
						kind: "named",
						name: parsed
					}))
			}),
			(naming) =>
				Result.map(declaredOf(scanned), (declared): GenerateMode => ({
					kind: "draft",
					naming,
					declared
				}))
		)
	}
	return Arr.match(names, {
		onEmpty: () => malformed({ kind: "unnamedCustom", command }),
		onNonEmpty: ([name]) =>
			Result.flatMap(migrationNameOf(name), (parsed) =>
				declares(scanned)
					? new DeclarationRefused({ fault: { kind: "custom" } }).pipe(cliError, Result.fail)
					: Result.succeed<GenerateMode>({ kind: "custom", name: parsed })
			)
	})
}

/** A command that drafts, generate or draft-key, over the request generate's flags make (DraftRequest). */
const parseDrafting = (
	command: DraftingCommand,
	rest: ReadonlyArray<string>
): Result.Result<CommandLine, CliError> =>
	Result.flatMap(scan(command, rest), (scanned) =>
		Result.map(modeOf(command, scanned), (mode): CommandLine => ({
			kind: "compile",
			config: scanned.config,
			command: { kind: command, mode, installation: installationChoice(scanned) },
			phases: phasesOf(scanned)
		}))
	)

/** `grizzle check`, which compiles, over its configuration alone, with `--phases` where it is given. */
const parseCheck = (rest: ReadonlyArray<string>): Result.Result<CommandLine, CliError> =>
	Result.map(scan("check", rest), (scanned): CommandLine => ({
		kind: "compile",
		config: scanned.config,
		command: { kind: "check" },
		phases: phasesOf(scanned)
	}))

/** A command over the committed files alone, which takes `--installation` alone (errors.ts commandFlags). */
const parseDeploy = (
	command: Exclude<DeployCommand["kind"], "migrate" | "plan">,
	rest: ReadonlyArray<string>
): Result.Result<CommandLine, CliError> =>
	Result.map(scan(command, rest), (scanned): CommandLine => ({
		kind: "deploy",
		config: scanned.config,
		command: { kind: command, installation: installationChoice(scanned) }
	}))

/** The value of the valued flag `flag` a scan read, where it was given. */
const valueOf = (scanned: Scanned, flag: ValuedFlag): Option.Option<string> =>
	Arr.findFirst(scanned.given, (g) =>
		g.kind === "valued" && g.flag === flag ? Option.some(g.value) : Option.none()
	)

/**
 * `--former-role-prefix`'s statement of the space the crossing's former roles stand under: `stated`, the prefixed space
 * of the prefix it gives (prefixedSpaceOf), refused where the rule refuses the prefix; `unstated` where it is not given.
 */
const formerRolesOf = (scanned: Scanned): Result.Result<StatedFormerSpace, CliError> =>
	Option.match(valueOf(scanned, formerRolePrefixFlag), {
		onNone: () => Result.succeed<StatedFormerSpace>({ kind: "unstated" }),
		onSome: (value) =>
			Result.match(toResult(prefixedSpaceOf(value)), {
				onSuccess: (space) => Result.succeed<StatedFormerSpace>({ kind: "stated", space }),
				onFailure: (fault) => malformed({ kind: "badFormerRolePrefix", value, fault })
			})
	})

/** `grizzle plan`'s arguments: a deploy command's, and its `--former-role-prefix` where given (formerRolesOf). */
const parsePlan = (rest: ReadonlyArray<string>): Result.Result<CommandLine, CliError> =>
	Result.flatMap(scan("plan", rest), (scanned) =>
		Result.map(formerRolesOf(scanned), (formerRoles): CommandLine => ({
			kind: "deploy",
			config: scanned.config,
			command: { kind: "plan", installation: installationChoice(scanned), formerRoles }
		}))
	)

/** The text `--ready` takes before a file's path. */
const readyFilePrefix = "file:"

/**
 * `--ready`'s statement of where the run says its installation is ready (Ready): `line` or `file:<path>`, a path not
 * empty, as given; anything else refused at the flag; `immediate` where it is not given, the one place that states it.
 */
const readyOf = (scanned: Scanned): Result.Result<Ready, CliError> =>
	Option.match(valueOf(scanned, readyFlag), {
		onNone: () => Result.succeed<Ready>({ kind: "immediate" }),
		onSome: (value) => {
			if (value === "line") {
				return Result.succeed<Ready>({ kind: "line" })
			}
			const path = Str.startsWith(readyFilePrefix)(value)
				? Str.slice(readyFilePrefix.length)(value)
				: ""
			return Str.isNonEmpty(path)
				? Result.succeed<Ready>({ kind: "file", path })
				: malformed({ kind: "badReady", value })
		}
	})

/**
 * `grizzle migrate`'s arguments: a deploy command's, its required `--lock-wait`, whole seconds (LockWait), its
 * `--former-role-prefix` where given (formerRolesOf), and its `--ready` (readyOf).
 */
const parseMigrate = (rest: ReadonlyArray<string>): Result.Result<CommandLine, CliError> =>
	Result.flatMap(scan("migrate", rest), (scanned) =>
		Option.match(valueOf(scanned, lockWaitFlag), {
			onNone: () => malformed({ kind: "noLockWait" }),
			onSome: (value) =>
				value.length > 0 && isAsciiDigits(value, 0, value.length)
					? Result.flatMap(formerRolesOf(scanned), (formerRoles) =>
							Result.map(readyOf(scanned), (ready): CommandLine => ({
								kind: "deploy",
								config: scanned.config,
								command: {
									kind: "migrate",
									installation: installationChoice(scanned),
									lockWait: { millis: Number(value) * 1000 },
									formerRoles,
									ready
								}
							}))
						)
					: malformed({ kind: "badLockWait", value })
		})
	)

/** How each command's arguments read, keyed by the command, so every command is read, and one way. */
const parsers: {
	readonly [C in CommandName]: (rest: ReadonlyArray<string>) => Result.Result<CommandLine, CliError>
} = {
	generate: (rest) => parseDrafting("generate", rest),
	"draft-key": (rest) => parseDrafting("draft-key", rest),
	check: parseCheck,
	plan: parsePlan,
	migrate: parseMigrate,
	drift: (rest) => parseDeploy("drift", rest),
	"vacuum-analyze": (rest) => parseDeploy("vacuum-analyze", rest),
	reindex: (rest) => parseDeploy("reindex", rest),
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
