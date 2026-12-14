import { Array as Arr, Data, Formatter, type PlatformError, Redacted, Result } from "effect"
import { readHost } from "#adapter/engine.ts"
import {
	type ConnectionEnvironmentRefused,
	type SettingFault as ConnectionSettingFault,
	settingFaultText
} from "#adapter/errors/failures.ts"
import { type MetaFault, metaFaultText } from "#adapter/migrate/errors.ts"
import type { ServedRefusal } from "#adapter/served/compile.ts"
import type { DraftInput } from "#cli/draft-inputs.ts"
import type { CheckFinding } from "#cli/files-check.ts"
import { chainFinding, cliFix, refusalText, treeFinding } from "#cli/refusals.ts"
import type { DeclarationRefused } from "#cli/renames.ts"
import type { RelationWrite, WorkloadPlace } from "#compiler/plan/change.ts"
import type { CompileError, LocSite, RecordedFormat } from "#compiler/plan/common.ts"
import {
	formatRefusal,
	isCompileError,
	manifestFileName,
	type InstallationKey,
	type InstallationKeyFault,
	installationKeyFaultText,
	maxRolePrefixBytes,
	metaFileName,
	nominal,
	planAdvices,
	recordedFormatText,
	refusalSite,
	rolePrefixFaultText,
	siteText,
	snapshotFileName
} from "#compiler/plan/migrate.ts"
import type { UnservedReason } from "#compiler/plan/migration.ts"
import type { RolePrefixFault } from "#compiler/plan/runtime.ts"
import type { LiveGap } from "#compiler/plan/serve.ts"

/**
 * The failure of a `grizzle` command outside the apply runner.
 *
 * The apply runner fails with its own MigrateError (adapter/migrate/errors.ts), whose stage says what the database
 * holds. Everything the command line itself refuses is a CliError, whose classified case is its `reason`: one of the
 * classes here, each a Data.TaggedError carrying exactly what was refused and rendering its own `message`. What
 * follows from a reason is a getter of the error, never a stored field: the stage it stopped at, and the declared
 * schema it concerns. The stages:
 *
 * - `usage`: the command line does not name one of the commands, or names it with a malformed argument, a migration
 *   name of no folder's shape, a rename or drop its text shows wrong, or a schema choice the configuration does not
 *   allow;
 * - `config`: the configuration file the command names is missing, fails to load, or is not a configuration
 *   (config.ts), or migrate and drift refuse its connection (connection.ts);
 * - `environment`: migrate and drift refuse the process environment grizzle runs in, which sets a startup variable pg
 *   would send at their sessions' startup (connection.ts ownerEnvironment);
 * - `filesystem`: the migrations directory could not be read or written, or holds what no generator wrote;
 * - `snapshot`: a schema's committed snapshot.json is not the generator's (edited, or of another schema), or it and the
 *   schema's folders disagree, so neither a draft nor an apply could continue the chain;
 * - `format`: a schema's committed snapshot.json, or a folder's meta.json, records another format than this grizzle's,
 *   or none (core/format-version.ts formatOf), which no grizzle converts: the installation is purged and drafted afresh;
 * - `codes`: a roster declares its handles out of the order of the codes the committed snapshot records for them, so
 *   no draft could keep every stored code's meaning;
 * - `generate`: the compiler refused the schema, its logins' workloads or the draft, or a login's served workload.
 *
 * The stage says where the command stopped; what the operator does next follows from the reason's whole variant (CliError
 * `fix`, cli/refusals.ts), since one stage stops for reasons whose fixes differ, and a reason's message states what it
 * found alone.
 *
 * Every refusal but one happens before anything is written: a generate writes no folder of any schema until every
 * configured schema has drafted, and an apply hands nothing to the runner until every schema's directory reads; putting
 * the drafts in place can fail part way (PlacingFailed), which names what it had put in place.
 *
 * A failure underneath is grizzle's own classified value where it is one (a CompileError, a FileFailure read once off
 * the platform's); a foreign value is held as a Thrown: what importing the configuration file threw, and what the
 * configuration's connection threw. Nothing a CliError reports carries a credential, a connection password or a stored
 * value: the configuration is named by its keys, its connection by the setting the connection parser refuses, a thrown
 * value by its name and message alone, and the compiler's diagnostics carry source locations and capabilities only.
 */
export type CliStage =
	| "usage"
	| "config"
	| "environment"
	| "filesystem"
	| "snapshot"
	| "format"
	| "codes"
	| "generate"

/**
 * A file system failure as a refusal states it, read once where it was caught (fileFailure): the path it failed at,
 * the operating system's error code (ENOENT, EACCES, ...) or, where the platform carries none, its kind, and what the
 * platform said of it. Effect's PlatformError is an unstable API, so no reason holds it; a file system failure names
 * no credential.
 */
export interface FileFailure {
	readonly path: string
	readonly code: string
	readonly said: string
}

/**
 * The FileFailure of `failure`, a file system operation's on `at`: its path the one the platform names, else `at`; its
 * code the operating system's error's, else the platform's kind; what it said, the platform's description, else its
 * message.
 */
export const fileFailure = (failure: PlatformError.PlatformError, at: string): FileFailure => {
	const reason = failure.reason
	if (reason._tag === "BadArgument") {
		return { path: at, code: reason._tag, said: reason.description ?? reason.message }
	}
	const os: unknown = reason.cause
	return {
		path: typeof reason.pathOrDescriptor === "string" ? reason.pathOrDescriptor : at,
		code: Error.isError(os) && "code" in os && typeof os.code === "string" ? os.code : reason._tag,
		said: reason.description ?? reason.message
	}
}

/** A file system failure as a refusal's message states it: its path, what the platform said and its code. */
const fileFailureText = (failure: FileFailure): string =>
	`${failure.path}: ${failure.said} (${failure.code})`

declare const thrownBrand: unique symbol

/**
 * What a refusal states of a thrown value, as values (saidOf): a CompileError a builder threw by its message (its reason,
 * location and sentence) and where it was built, its call site unread (core/errors.ts refusalSite); any other Error by its name and message; an Error whose name or message throws when read, or
 * is no text, as unreadable; and a value that is no Error by nothing of its content, which is data, not a message, and
 * may hold a credential. A Redacted value an Error's message interpolates reads as its own rendering, `<redacted>`.
 */
export type Said =
	| { readonly kind: "compileError"; readonly message: string; readonly site: LocSite }
	| { readonly kind: "error"; readonly name: string; readonly message: string }
	| { readonly kind: "unreadable" }
	| { readonly kind: "noError" }

/**
 * What the application's code threw, read once where it was caught (thrownOf): the value itself, `cause`, held Redacted,
 * so no rendering of a refusal (its message, Formatter, inspect, JSON) shows any of its data, and `said`, what a refusal
 * states of it. Only thrownOf mints one, so a refusal never states what it did not read off its own cause.
 */
export interface Thrown {
	readonly cause: Redacted.Redacted<unknown>
	readonly said: Said
	readonly [thrownBrand]: true
}

/** The parts of a Thrown, which thrownOf alone brands. */
interface ThrownParts {
	readonly cause: Redacted.Redacted<unknown>
	readonly said: Said
}

const unreadable: Said = { kind: "unreadable" }

/** What a refusal states of `thrown` (Said), its name and message read once each. */
const saidOf = (thrown: unknown): Said => {
	if (isCompileError(thrown)) {
		const message: unknown = thrown.message
		return typeof message === "string"
			? { kind: "compileError", message, site: refusalSite(thrown) }
			: unreadable
	}
	if (Error.isError(thrown)) {
		const name: unknown = thrown.name
		const message: unknown = thrown.message
		return typeof name === "string" && typeof message === "string"
			? { kind: "error", name, message }
			: unreadable
	}
	return { kind: "noError" }
}

/** A Said as a refusal's message states it. */
const saidText = (said: Said): string => {
	switch (said.kind) {
		case "compileError":
			return `CompileError ${said.message}`
		case "error":
			return `${said.name}: ${said.message}`
		case "unreadable":
			return "an Error whose name or message is no text, or throws when read"
		case "noError":
			return "a value that is no Error, whose content no refusal quotes"
	}
}

/**
 * The Thrown of `thrown`, read once at the boundary (adapter/engine.ts readHost): its name and message read now, once,
 * so a getter that answers otherwise later, or throws, meets nothing that reads it again; an Error whose reading throws
 * is said to be unreadable.
 */
export const thrownOf = (thrown: unknown): Thrown =>
	nominal<ThrownParts, Thrown>()({
		cause: Redacted.make(thrown),
		said: Result.merge(readHost(unreadable, () => Result.succeed(saidOf(thrown))))
	})

/** A refusal's text with the call site `site` beside it, by its path from `root`, where it has one. */
const sitedText = (text: string, site: LocSite, root: string): string => {
	const at = site.kind === "site" ? siteText(site.site, root) : undefined
	return at === undefined ? text : `${text} (${at})`
}

/** The installations `keys`, by their keys, as a refusal lists them, `none` for none. */
const keyListText = (keys: ReadonlyArray<InstallationKey>): string =>
	Arr.match(keys, {
		onEmpty: () => "none",
		onNonEmpty: (listed) => Arr.join(listed, ", ")
	})

/**
 * The commands of the command line, in the usage's order: the one list of them, which the parse reads a command line's
 * first word against (args.ts parseArgs) and a refusal of any other word names.
 */
export const commandNames = [
	"generate",
	"draft-key",
	"check",
	"plan",
	"migrate",
	"drift",
	"vacuum-analyze",
	"reindex",
	"names",
	"roles",
	"uninstall"
] as const
export type CommandName = (typeof commandNames)[number]

/** The commands that draft, by generate's flags: generate, and draft-key, which digests its draft's inputs. */
export type DraftingCommand = Extract<CommandName, "generate" | "draft-key">

/**
 * The flags of `grizzle generate`: its switches, the flags that take a value once, and the flags that take one each
 * time they are given, a declaration each (renames.ts): a rename, a drop, or a data step's write. `--phases`, the one switch `grizzle check` takes too, reports
 * the run's phases on stderr (phases.ts).
 */
export const generateFlags = {
	switches: ["custom", "phases"],
	valued: ["name", "installation"],
	repeated: ["rename", "drop", "writes"]
} as const
export type SwitchFlag = (typeof generateFlags.switches)[number]
/** The valued flag only `grizzle migrate` takes: `--lock-wait <seconds>`, the run's lock wait (apply.ts LockWait). */
export const lockWaitFlag = "lock-wait"
/**
 * The valued flag `grizzle migrate` and `grizzle plan` take: `--former-role-prefix <prefix>`, the role prefix the crossing's
 * former roles stand under where it is not the connection's (adapter/migrate/former-roles.ts StatedFormerSpace).
 */
export const formerRolePrefixFlag = "former-role-prefix"
export type ValuedFlag =
	| (typeof generateFlags.valued)[number]
	| typeof lockWaitFlag
	| typeof formerRolePrefixFlag
export type RepeatedFlag = (typeof generateFlags.repeated)[number]
type Flag = SwitchFlag | ValuedFlag

/** The flags a command takes, each one of generate's: switches, flags that take a value once, and flags that take one each time. */
interface Flags {
	readonly switches: ReadonlyArray<SwitchFlag>
	readonly valued: ReadonlyArray<ValuedFlag>
	readonly repeated: ReadonlyArray<RepeatedFlag>
}

/** The flag of the commands over the committed files: `--installation`, which chooses one committed installation. */
const deployFlags: Flags = { switches: [], valued: ["installation"], repeated: [] }

/**
 * The flags each command takes, keyed by the command, which the parse admits (args.ts scan) and a refusal of any other
 * option names: generate's, which draft-key takes exactly, as it digests the draft they ask for (draft-inputs.ts);
 * `--phases` alone for check; and `--installation` alone for the commands that only read the committed files.
 */
export const commandFlags: { readonly [C in CommandName]: Flags } = {
	generate: generateFlags,
	"draft-key": generateFlags,
	check: { switches: ["phases"], valued: [], repeated: [] },
	plan: { switches: [], valued: ["installation", formerRolePrefixFlag], repeated: [] },
	migrate: {
		switches: [],
		valued: ["installation", lockWaitFlag, formerRolePrefixFlag],
		repeated: []
	},
	drift: deployFlags,
	"vacuum-analyze": deployFlags,
	reindex: deployFlags,
	names: deployFlags,
	roles: deployFlags,
	uninstall: deployFlags
}

/** The options `flags` spell, `--` before each: the switches, then the valued flags, then the repeated ones. */
const optionsOf = (flags: Flags): ReadonlyArray<string> =>
	Arr.map([...flags.switches, ...flags.valued, ...flags.repeated], (flag) => `--${flag}`)

/** `words` as a sentence lists them: the one word, or the rest joined by commas and the last after "and". */
const listText = (words: Arr.NonEmptyReadonlyArray<string>): string =>
	Arr.match(Arr.initNonEmpty(words), {
		onEmpty: () => Arr.headNonEmpty(words),
		onNonEmpty: (rest) => `${Arr.join(rest, ", ")} and ${Arr.lastNonEmpty(words)}`
	})

/**
 * How a command line fails to parse: its command is none of them; a command is given no configuration file, or an
 * argument besides it; an option is not one its command takes; a flag is given twice; a valued flag has no value; or a
 * custom migration has no name.
 */
type ArgumentFault =
	| { readonly kind: "unknownCommand"; readonly command: string }
	| { readonly kind: "noConfig"; readonly command: CommandName }
	| {
			readonly kind: "unexpectedArgument"
			readonly command: CommandName
			readonly argument: string
	  }
	| { readonly kind: "unknownOption"; readonly command: CommandName; readonly option: string }
	| { readonly kind: "repeatedFlag"; readonly flag: Flag }
	| { readonly kind: "flagWithoutValue"; readonly flag: ValuedFlag | RepeatedFlag }
	| { readonly kind: "unnamedCustom"; readonly command: DraftingCommand }
	| { readonly kind: "noLockWait" }
	| { readonly kind: "badLockWait"; readonly value: string }
	| {
			readonly kind: "badFormerRolePrefix"
			readonly value: string
			readonly fault: RolePrefixFault
	  }

/** The command line does not parse, for `fault` (args.ts). */
export class ArgumentsRefused extends Data.TaggedError("ArgumentsRefused")<{
	readonly fault: ArgumentFault
}> {
	override get message(): string {
		const fault = this.fault
		switch (fault.kind) {
			case "unknownCommand":
				return `unknown command ${Formatter.format(fault.command)}; the commands are ${listText(commandNames)}`
			case "noConfig":
				return `grizzle ${fault.command} needs the configuration file as its argument: grizzle ${fault.command} <config>`
			case "unexpectedArgument": {
				const refused = `grizzle ${fault.command} takes one argument, the configuration file, not also ${Formatter.format(fault.argument)}`
				return Arr.contains(commandFlags[fault.command].valued, "name")
					? `${refused}; name the migration with --name`
					: refused
			}
			case "unknownOption":
				return Arr.match(optionsOf(commandFlags[fault.command]), {
					onEmpty: () =>
						`grizzle ${fault.command} takes no option, not ${Formatter.format(fault.option)}`,
					onNonEmpty: (options) =>
						`unknown option ${Formatter.format(fault.option)}; grizzle ${fault.command} takes ${listText(options)}`
				})
			case "repeatedFlag":
				return `--${fault.flag} is given twice`
			case "flagWithoutValue":
				return `--${fault.flag} needs a value`
			case "unnamedCustom":
				return `grizzle ${fault.command} --custom needs --name: a custom migration is named by its data step`
			case "noLockWait":
				return `grizzle migrate needs --lock-wait <seconds>: how long it waits for the locks a folder takes at once, the window the run may hold the installation's writers off`
			case "badLockWait":
				return `--lock-wait takes a whole number of seconds, 0 or more, not ${Formatter.format(fault.value)}`
			case "badFormerRolePrefix":
				return `--former-role-prefix takes a role prefix, not ${Formatter.format(fault.value)}: ${rolePrefixFaultText(fault.fault)}`
		}
	}
}

/** The migration name `--name` gives, `migration`, is not of a folder name's shape (args.ts); whether it fits its
 * folder's name is its ordinal's question too, refused where the folder is named (folder.ts folderName). */
export class MigrationNameRefused extends Data.TaggedError("MigrationNameRefused")<{
	readonly migration: string
}> {
	override get message(): string {
		return `migration name ${Formatter.format(this.migration)} is not lowercase ASCII letters and digits joined by _ or -`
	}
}

/**
 * Where `--installation` chooses from: the configuration's schemas, for the commands that compile them, or the installations
 * the migrations directory commits, for the commands over the committed files (committed.ts committedInstallations).
 */
export type ChoiceSource = "configuration" | "migrations"

/** How a refusal of a choice from each source words it. */
const choiceWords: {
	readonly [S in ChoiceSource]: {
		readonly several: string
		readonly one: string
		readonly listed: string
	}
} = {
	configuration: {
		several: "the configuration declares several schemas; it declares one",
		one: "configured schema",
		listed: "the configuration declares"
	},
	migrations: {
		several: "the migrations directory commits several installations; it commits one",
		one: "committed installation",
		listed: "the migrations directory commits"
	}
}

/**
 * What one installation's alone, without `--installation` among several, is: a custom migration, a draft's declared renames,
 * drops and writes, by the flags that gave them, each a configured schema's; or an uninstall, which drops one committed
 * installation.
 */
type OneOnly =
	| { readonly kind: "custom" }
	| { readonly kind: "declarations"; readonly flags: Arr.NonEmptyReadonlyArray<RepeatedFlag> }
	| { readonly kind: "uninstall" }

/** Where a command of one installation's chooses from, and what makes it one installation's, in words. */
const oneOnlyText = (by: OneOnly): { readonly from: ChoiceSource; readonly what: string } => {
	switch (by.kind) {
		case "custom":
			return { from: "configuration", what: "a custom migration is a folder of one schema" }
		case "declarations":
			return {
				from: "configuration",
				what: `${listText(Arr.map(by.flags, (f) => `--${f}`))} declare${by.flags.length === 1 ? "s" : ""} one schema's changes`
			}
		case "uninstall":
			return { from: "migrations", what: "grizzle uninstall drops one installation" }
	}
}

/**
 * The installations a command applies to cannot be chosen from `from`: `--installation` given while it holds one,
 * `--installation` naming none of its `schemas`, or, while it holds several, a command of one installation's (OneOnly)
 * without `--installation`.
 */
type InstallationChoiceFault =
	| { readonly kind: "single"; readonly from: ChoiceSource }
	| {
			readonly kind: "unknown"
			readonly from: ChoiceSource
			readonly named: string
			readonly keys: ReadonlyArray<InstallationKey>
	  }
	| {
			readonly kind: "unchosen"
			readonly by: OneOnly
			readonly keys: ReadonlyArray<InstallationKey>
	  }

export class InstallationChoiceRefused extends Data.TaggedError("InstallationChoiceRefused")<{
	readonly fault: InstallationChoiceFault
}> {
	override get message(): string {
		const fault = this.fault
		switch (fault.kind) {
			case "single":
				return `--installation is accepted only when ${choiceWords[fault.from].several}`
			case "unknown":
				return `--installation ${fault.named} names no ${choiceWords[fault.from].one}; ${choiceWords[fault.from].listed} ${keyListText(fault.keys)}`
			case "unchosen": {
				const only = oneOnlyText(fault.by)
				return `${only.what}, and ${choiceWords[only.from].listed} ${keyListText(fault.keys)}; name one with --installation`
			}
		}
	}
}

/** The configuration file the command names, `file`, does not exist. */
export class ConfigMissing extends Data.TaggedError("ConfigMissing")<{
	readonly file: string
}> {
	override get message(): string {
		return `${this.file} does not exist`
	}
}

/** The configuration file `file` could not be imported: `thrown` is what its import, or the file system, threw. */
export class ConfigUnloaded extends Data.TaggedError("ConfigUnloaded")<{
	readonly file: string
	readonly thrown: Thrown
}> {
	override get message(): string {
		return `${this.file} failed to load: ${saidText(this.thrown.said)}`
	}
}

/**
 * The configuration file `file`'s installations could not be imported: `thrown` is what its `installations` threw or
 * the import it returned rejected with.
 */
export class InstallationsUnloaded extends Data.TaggedError("InstallationsUnloaded")<{
	readonly file: string
	readonly thrown: Thrown
}> {
	override get message(): string {
		return `the installations of ${this.file} failed to load: ${saidText(this.thrown.said)}`
	}
}

/**
 * The configuration file `file` imports, through the modules it reaches, files of its migrations directory
 * `migrations`, which `grizzle generate` writes (`read`, each absolute, in the order Node loaded them): a configuration
 * that reads what generate writes stops loading as soon as a file of it is of another format, removed or not yet
 * written, and then the generate that would write it again cannot run, and a draft would be a function of its own
 * output. So no module a configuration reaches imports one; a running application's entry imports its served files.
 */
export class ConfigReadsGenerated extends Data.TaggedError("ConfigReadsGenerated")<{
	readonly file: string
	readonly migrations: string
	readonly read: readonly [string, ...Array<string>]
}> {
	override get message(): string {
		return `${this.file} imports files grizzle generate writes in ${this.migrations}: ${Arr.join(this.read, ", ")}; a configuration that reads them cannot load once generate rewrites them`
	}
}

/**
 * The configuration file `file` has no default export, or its default export is no object, no object defineConfig
 * built, or one whose settings do not read as data (a getter, a setter or a refusing proxy: core/host.ts readCaller).
 */
export class ExportRefused extends Data.TaggedError("ExportRefused")<{
	readonly file: string
	readonly fault: "missing" | "notAnObject" | "notDefined" | "unreadable"
}> {
	override get message(): string {
		switch (this.fault) {
			case "missing":
				return `${this.file} has no default export`
			case "notAnObject":
				return `the default export of ${this.file} must be a configuration object`
			case "notDefined":
				return `the default export of ${this.file} is no configuration defineConfig built`
			case "unreadable":
				return `the default export of ${this.file} must be a configuration whose settings read as data: no getter, setter or refusing proxy`
		}
	}
}

/** The settings of a configuration, in the order a refusal lists them; each is required. */
export const configSettings = [
	"installations",
	"migrations",
	"rolePrefixBytes",
	"planAdvice",
	"connection"
] as const

/**
 * The settings whose value the configuration reads itself, and the installations module's two exports; `connection` is
 * an Effect migrate and drift run, so the configuration refuses only a connection that is no Effect (SettingFault
 * `unconnected`).
 */
type ReadSetting =
	| "installations"
	| "schema"
	| "logins"
	| "migrations"
	| "rolePrefixBytes"
	| "planAdvice"

const malformedSettingText: Readonly<Record<ReadSetting, string>> = {
	installations:
		'installations must be a record of the configuration\'s installations, each under its installation key, a function importing the module that exports its schema and logins: installations: { app: () => import("./src/installations.ts") }',
	schema:
		"an installation module's schema must be the declared schema value to migrate, its top level, a schema(...) or schema.extend(...) value",
	logins:
		"an installation module's logins must be a list of the login values whose roles its migrations install, and whose workloads plan its indexes",
	migrations:
		"migrations must be a nonempty path of the migrations directory, absolute or relative to the configuration file's directory",
	rolePrefixBytes: `rolePrefixBytes must be an integer from 0 to ${maxRolePrefixBytes}: the bytes of the longest role prefix an installation of the configuration is under, 0 where none is under one`,
	planAdvice: `planAdvice must be one of ${Arr.join(
		Arr.map(planAdvices, (m) => `"${m}"`),
		", "
	)}: "pinned" where the database loads pg_plan_advice, "absent" where it has no such library`
}

/**
 * A setting no configuration has (`unknown`), one whose value is not of its kind (`malformed`), or the connection
 * not given as an Effect (`unconnected`).
 */
type SettingFault =
	| { readonly kind: "unknown"; readonly setting: string }
	| { readonly kind: "malformed"; readonly setting: ReadSetting }
	| { readonly kind: "key"; readonly fault: InstallationKeyFault }
	| { readonly kind: "keyless" }
	| { readonly kind: "unconnected" }

export class SettingRefused extends Data.TaggedError("SettingRefused")<{
	readonly fault: SettingFault
}> {
	override get message(): string {
		const fault = this.fault
		switch (fault.kind) {
			case "unknown":
				return `the configuration has no setting ${Formatter.format(fault.setting)}; its settings are ${Arr.join(configSettings, ", ")}`
			case "malformed":
				return malformedSettingText[fault.setting]
			case "key":
				return `installations must declare each installation under ${installationKeyFaultText(fault.fault)}`
			case "keyless":
				return 'installations declares no installation: every installation is declared under its key, the one identity of its migration history, its migrations directory and every name it installs, installations: { app: () => import("./src/installations.ts") }'
			case "unconnected":
				return "connection must be an Effect yielding where grizzle migrate and grizzle drift connect, as the role that owns the schemas"
		}
	}
}

/**
 * `schemas[index]` is no schema value, does not compile, or installs a level in the PostgreSQL schema `ident`, which a
 * level of the declared schema `other`, listed before it, is installed in too.
 */
type SchemaEntryFault =
	| { readonly kind: "notBuilt" }
	| { readonly kind: "uncompiled"; readonly error: CompileError }
	| {
			readonly kind: "shared"
			readonly level: string
			readonly other: InstallationKey
			readonly otherLevel: string
			readonly ident: string
	  }

export class SchemaEntryRefused extends Data.TaggedError("SchemaEntryRefused")<{
	readonly key: InstallationKey
	readonly fault: SchemaEntryFault
}> {
	override get message(): string {
		const at = `the schema of installation ${this.key}`
		const fault = this.fault
		switch (fault.kind) {
			case "notBuilt":
				return `${at} is not a schema value built by schema(...) or schema.extend(...)`
			case "uncompiled":
				return `${at} does not compile: ${fault.error.message}`
			case "shared":
				return `installation ${this.key}'s level ${fault.level} and installation ${fault.other}'s level ${fault.otherLevel} both render the PostgreSQL schema ${fault.ident}; each PostgreSQL schema is one installation's, under its key`
		}
	}
}

/**
 * A login of a schema, `name`, or a role `name` of login `login`: what already holds a name alike to one a login takes,
 * or whose PostgreSQL role is too long.
 */
type NameHolder =
	| { readonly kind: "login"; readonly name: string }
	| { readonly kind: "role"; readonly name: string; readonly login: string }

/** A login or a role, as a refusal names it. */
const holderText = (holder: NameHolder): string =>
	holder.kind === "login" ? `login ${holder.name}` : `role ${holder.name} of login ${holder.login}`

/**
 * `logins[index]` is no login value, does not compile, is over a schema `schemas` does not list or over another version
 * of one it does, names a login or role (`name`) alike to a name another login or role of its schema holds: their
 * segments agree, so both would be the one PostgreSQL role `<schema>__<conversion>`; or names a login or role whose
 * PostgreSQL role, its stem `role` under a role prefix of the configuration's `rolePrefixBytes` (`prefixBytes`), takes
 * `bytes`, past PostgreSQL's `limit`, which would cut it short and so install no role of that name.
 */
type LoginEntryFault =
	| { readonly kind: "notBuilt" }
	| { readonly kind: "uncompiled"; readonly error: CompileError }
	| { readonly kind: "unlisted"; readonly login: string; readonly declared: string }
	| { readonly kind: "otherVersion"; readonly login: string; readonly declared: string }
	| {
			readonly kind: "nameTaken"
			readonly login: string
			readonly name: string
			readonly holder: NameHolder
			readonly declared: string
	  }
	| {
			readonly kind: "roleTooLong"
			readonly login: string
			readonly holder: NameHolder
			readonly role: string
			readonly prefixBytes: number
			readonly bytes: number
			readonly limit: number
	  }

export class LoginEntryRefused extends Data.TaggedError("LoginEntryRefused")<{
	readonly key: InstallationKey
	readonly index: number
	readonly fault: LoginEntryFault
}> {
	override get message(): string {
		const at = `logins[${this.index}] of installation ${this.key}`
		const fault = this.fault
		switch (fault.kind) {
			case "notBuilt":
				return `${at} is not a login value built by login(...)`
			case "uncompiled":
				return `${at} does not compile: ${fault.error.message}`
			case "unlisted":
				return `${at} (${fault.login}) is over schema ${fault.declared}, which is no level of the installation's schema; a login is installed with its installation`
			case "otherVersion":
				return `${at} (${fault.login}) is over another version of schema ${fault.declared} than the installation's schema holds; a login must be built over the installation's schema value`
			case "nameTaken":
				return `${at} (${fault.login}) names ${fault.name}, one name with ${holderText(fault.holder)} of schema ${fault.declared}: their PostgreSQL roles, <schema>__<name>, would be one`
			case "roleTooLong":
				return `${at} (${fault.login}): the PostgreSQL role of ${holderText(fault.holder)}, ${fault.role}, takes ${fault.bytes} bytes under a role prefix of ${fault.prefixBytes} bytes (<prefix>__${fault.role}, rolePrefixBytes), past PostgreSQL's ${fault.limit}, which would cut it short`
		}
	}
}

/**
 * The configuration's `connection` is refused: the setting the connection parser refuses and the rule it breaks
 * (adapter/connection/config.ts parseConnection, SettingFault), as a DbConfig's is, never a value.
 */
export class ConnectionRefused extends Data.TaggedError(
	"ConnectionRefused"
)<ConnectionSettingFault> {
	override get message(): string {
		return settingFaultText(this)
	}
}

/**
 * The configuration's `connection` Effect failed or died instead of yielding where `grizzle migrate` and `grizzle
 * drift` connect: `thrown` is its failure or its defect, its cause held Redacted, and the refusal states its name and
 * message (Thrown).
 */
export class ConnectionFailed extends Data.TaggedError("ConnectionFailed")<{
	readonly thrown: Thrown
}> {
	override get message(): string {
		return `connection failed with ${saidText(this.thrown.said)} instead of yielding where grizzle migrate and grizzle drift connect`
	}
}

/**
 * The migrations directory of `schema` holds what no generator writes: `directory`, its directory, is no directory; it
 * holds `entry`, neither a snapshot file, the served, openapi or mcp directory nor a migration folder; its served
 * directory, its openapi directory or its mcp directory, `directory`, holds `entry`, a file of none of the names `named`, those of the login files generate
 * writes there (files.ts loginFiles); it holds one of the snapshot's two files, `present`, without the other,
 * `missing`, which generate writes together; the migration folder at `folder` has no meta.json, or holds `entry`,
 * which is no file; or its file `file` holds bytes that are no UTF-8 (adapter/boundary/files.ts NotUtf8).
 */
type TreeFault =
	| { readonly kind: "notDirectory"; readonly directory: string }
	| { readonly kind: "strayEntry"; readonly directory: string; readonly entry: string }
	| {
			readonly kind: "strayServed" | "strayDocument" | "strayCatalogue"
			readonly directory: string
			readonly entry: string
			readonly named: ReadonlyArray<string>
	  }
	| {
			readonly kind: "halfSnapshot"
			readonly directory: string
			readonly present: string
			readonly missing: string
	  }
	| { readonly kind: "unsnapshotted"; readonly directory: string }
	| { readonly kind: "noMeta"; readonly folder: string }
	| { readonly kind: "notAFile"; readonly folder: string; readonly entry: string }
	| { readonly kind: "brokenParts"; readonly directory: string; readonly file: string }
	| { readonly kind: "notUtf8"; readonly file: string }

export class TreeRefused extends Data.TaggedError("TreeRefused")<{
	readonly key: InstallationKey
	readonly fault: TreeFault
}> {
	override get message(): string {
		const fault = this.fault
		switch (fault.kind) {
			case "notDirectory":
				return `${fault.directory} is not a directory; it is installation ${this.key}'s migrations directory`
			case "strayEntry":
				return `${fault.directory} holds ${fault.entry}, which is neither ${snapshotFileName}, ${manifestFileName}, the served directory, the openapi directory, the mcp directory nor a migration folder`
			case "strayServed":
				return `${fault.directory} holds ${fault.entry}, which is no file named ${Arr.join(fault.named, " or ")}; grizzle generate writes one served file and its served module's three files per login`
			case "strayDocument":
				return `${fault.directory} holds ${fault.entry}, which is no file named ${Arr.join(fault.named, " or ")}; grizzle generate writes one OpenAPI document per login`
			case "strayCatalogue":
				return `${fault.directory} holds ${fault.entry}, which is no file named ${Arr.join(fault.named, " or ")}; grizzle generate writes one MCP catalogue per login served through an MCP door`
			case "halfSnapshot":
				return `${fault.directory} holds ${fault.present} without ${fault.missing}; grizzle generate writes the two together`
			case "unsnapshotted":
				return `${fault.directory} holds migration folders but neither ${snapshotFileName} nor ${manifestFileName}; grizzle generate writes them with the folders`
			case "noMeta":
				return `migration folder ${fault.folder} has no ${metaFileName}; every drafted folder has one`
			case "notAFile":
				return `migration folder ${fault.folder} holds ${fault.entry}, which is not a file; a folder holds meta.json and its NN-<phase>.sql files`
			case "brokenParts":
				return `${fault.directory} holds parts of ${fault.file} that lay out no file grizzle generate writes: a file in parts is its parts numbered from 1 with none missing, at least two, and no whole ${fault.file} beside them`
			case "notUtf8":
				return `${fault.file} is not UTF-8 text; every file of a migrations directory is`
		}
	}
}

/**
 * The migrations directory holds `directory`, the installation of key `key`, whose level `level` is installed in the
 * PostgreSQL schema `schema`, which the level `otherLevel` of the installation `other` the directory holds before it is
 * installed in too: two whole rendered names alike. Each PostgreSQL schema is one installation's, so the commands over
 * the committed files refuse the directory (committed.ts committedInstallations): no uninstall could tell whose that
 * schema's objects are.
 */
export class SchemaClaimed extends Data.TaggedError("SchemaClaimed")<{
	readonly directory: string
	readonly key: InstallationKey
	readonly level: string
	readonly schema: string
	readonly other: InstallationKey
	readonly otherLevel: string
}> {
	override get message(): string {
		return `${this.directory} installs level ${this.level} of installation ${this.key} in the PostgreSQL schema ${this.schema}, which level ${this.otherLevel} of installation ${this.other} is installed in too; each PostgreSQL schema is one installation's`
	}
}

/** A finding as `grizzle check` prints it and CommittedFilesRefused states it: where, what, and its fix. */
export const findingText = (f: CheckFinding): string => `${f.where}: ${f.problem}; ${f.fix}`

/**
 * migrate's check of the committed files it would apply (files-check.ts checkFiles, every check `grizzle check` runs
 * over them, compiling nothing) found `findings`, each stating its own fix, so it refused before connecting: nothing ran.
 */
export class CommittedFilesRefused extends Data.TaggedError("CommittedFilesRefused")<{
	readonly findings: Arr.NonEmptyReadonlyArray<CheckFinding>
}> {
	override get message(): string {
		return `the committed files migrate would apply hold ${this.findings.length} finding${this.findings.length === 1 ? "" : "s"} grizzle check reports, so it refused before connecting and nothing ran:\n${Arr.join(Arr.map(this.findings, findingText), "\n")}`
	}
}

/** The migrations directory of `schema`, `directory`, could not be read, failing at `failure`'s path. */
export class TreeUnread extends Data.TaggedError("TreeUnread")<{
	readonly key: InstallationKey
	readonly directory: string
	readonly failure: FileFailure
}> {
	override get message(): string {
		return `${this.directory} could not be read: ${fileFailureText(this.failure)}`
	}
}

/** A drafted folder of `schema` would be written at `path`, which exists: a migration folder is never overwritten. */
export class FolderExists extends Data.TaggedError("FolderExists")<{
	readonly key: InstallationKey
	readonly path: string
}> {
	override get message(): string {
		return `${this.path} already exists; a migration folder is never overwritten`
	}
}

/**
 * A file of `schema` generate stages could not be written into its staging area, at `failure`'s path: nothing of the
 * run was put in place, and the staging area is removed as the command ends.
 */
export class StageUnwritten extends Data.TaggedError("StageUnwritten")<{
	readonly key: InstallationKey
	readonly failure: FileFailure
}> {
	override get message(): string {
		return `a file of ${this.key} could not be staged, and nothing was put in place: ${fileFailureText(this.failure)}`
	}
}

/**
 * Putting the drafts in place failed at `failure`'s path, after `placed`, every path the run had put in place or
 * removed by then, in order: the migrations directory holds those of this run and the committed files besides, so
 * the next generate refuses what they leave (a folder without its snapshot, or the files of two snapshots).
 */
export class PlacingFailed extends Data.TaggedError("PlacingFailed")<{
	readonly key: InstallationKey
	readonly placed: ReadonlyArray<string>
	readonly failure: FileFailure
}> {
	override get message(): string {
		return `putting the drafts in place failed at ${fileFailureText(this.failure)}, after ${Arr.match(
			this.placed,
			{
				onEmpty: () => "nothing was put in place",
				onNonEmpty: (placed) =>
					`${Arr.join(placed, ", ")} ${placed.length === 1 ? "was" : "were"} put in place or removed`
			}
		)}`
	}
}

/**
 * A file of `schema` generate would write, `file` in its migrations directory, holds `bytes` bytes, past `bound`
 * (cli/files.ts generatedFileMaxBytes, GitHub's warning size): an application imports it whole by its path, so generate
 * lays it out in no parts, and refuses it before writing anything.
 */
export class FileTooLarge extends Data.TaggedError("FileTooLarge")<{
	readonly key: InstallationKey
	readonly file: string
	readonly bytes: number
	readonly bound: number
}> {
	override get message(): string {
		return `${this.file} would hold ${String(this.bytes)} bytes, past the ${String(this.bound)} GitHub warns at; an application imports it whole by its path, so grizzle lays it out in no parts`
	}
}

/**
 * The migrations directory, `directory`, could not be listed as a command started (files.ts listMigrations), for
 * `cause`; it concerns no one installation.
 */
export class MigrationsUnread extends Data.TaggedError("MigrationsUnread")<{
	readonly directory: string
	readonly failure: FileFailure
}> {
	override get message(): string {
		return `${this.directory} could not be read: ${fileFailureText(this.failure)}`
	}
}

/**
 * Why a member of the draft's roster (draft-inputs.ts) gathers no inputs: an input of the member `input` could not be
 * read, failing at `failure`'s path; or no lockfile, `lockfile` (draft-inputs.ts lockfileName), stands at or above the
 * configuration file's directory, `directory`, so no
 * input would name a package the configuration or grizzle loads, and a key without one would stay as they change.
 */
export type DraftInputFault =
	| { readonly kind: "unread"; readonly input: DraftInput; readonly failure: FileFailure }
	| { readonly kind: "noLockfile"; readonly lockfile: string; readonly directory: string }

/** The draft `grizzle draft-key` digests has no key, for `fault`. */
export class DraftInputUnread extends Data.TaggedError("DraftInputUnread")<{
	readonly fault: DraftInputFault
}> {
	override get message(): string {
		const fault = this.fault
		switch (fault.kind) {
			case "unread":
				return `the draft's ${fault.input} input could not be read: ${fileFailureText(fault.failure)}`
			case "noLockfile":
				return `no ${fault.lockfile} stands at or above ${fault.directory}: the draft's key names every package its configuration and grizzle load by the lockfile that pins them, so a project without one has no key`
		}
	}
}

/** The snapshot.json and manifest.json of `schema` in `directory` do not decode as a snapshot, for `error`. */
export class SnapshotUnreadable extends Data.TaggedError("SnapshotUnreadable")<{
	readonly key: InstallationKey
	readonly directory: string
	readonly error: CompileError
}> {
	override get message(): string {
		return `${this.directory}/${snapshotFileName} and ${manifestFileName} are not a snapshot the generator wrote: ${this.error.message}`
	}
}

/**
 * The snapshot.json of `schema` in `directory` records another format than this grizzle's, `expected`, or none:
 * `recorded`, what it records (build.ts joinedSnapshot, ArtifactFormat). Nothing else of the pair is read, and no
 * grizzle converts it: the installation is drafted afresh (core/format.ts formatRefusal).
 */
export class SnapshotFormat extends Data.TaggedError("SnapshotFormat")<{
	readonly key: InstallationKey
	readonly directory: string
	readonly recorded: RecordedFormat
	readonly expected: string
}> {
	override get message(): string {
		return `${this.directory}: ${formatRefusal.snapshot.problem}: ${recordedFormatText(this.recorded, this.expected)}`
	}
}

/**
 * The meta.json of the folder `folder` of `schema` in `directory` records another format than this grizzle's,
 * `expected`, or none: `recorded`, what it records (render/folder.ts decodeMeta, ArtifactFormat). Nothing else of it
 * is read, and no grizzle converts it: the installation is drafted afresh (core/format.ts formatRefusal).
 */
export class MetaFormat extends Data.TaggedError("MetaFormat")<{
	readonly key: InstallationKey
	readonly directory: string
	readonly folder: string
	readonly recorded: RecordedFormat
	readonly expected: string
}> {
	override get message(): string {
		return `${this.directory}/${this.folder}: ${formatRefusal.meta.problem}: ${recordedFormatText(this.recorded, this.expected)}`
	}
}

/**
 * The snapshot.json in `directory`, the migrations directory of the installation of key `key`, is the snapshot of
 * another installation, of key `found`.
 */
export class SnapshotForeign extends Data.TaggedError("SnapshotForeign")<{
	readonly key: InstallationKey
	readonly directory: string
	readonly found: InstallationKey
}> {
	override get message(): string {
		return `${this.directory}/snapshot.json is the snapshot of installation ${this.found}, not of ${this.key}, whose migrations directory it stands in`
	}
}

/**
 * The migrations directory holds `directory`, named `entry`, which is no installation key (core/identity.ts
 * InstallationKey): every installation's directory is `<migrations>/<key>/`, so no other directory is one.
 */
export class DirectoryUnkeyed extends Data.TaggedError("DirectoryUnkeyed")<{
	readonly directory: string
	readonly entry: string
	readonly fault: InstallationKeyFault
}> {
	override get message(): string {
		return `${this.directory} is named ${this.entry}, which is no installation's directory: the directory of an installation is named by ${installationKeyFaultText(this.fault)}`
	}
}

/**
 * What breaks a schema's committed chain besides a folder's name (cli/committed.ts committedChain): a folder whose
 * meta.json does not read or is another schema's, as the one judge of a meta.json says (adapter/migrate/input.ts
 * ownMeta; one of another format is MetaFormat, refused at its own stage first), and the first folder named
 * `<ordinal>_<name>` whose source is not its predecessor's target, the empty snapshot's for the first
 * (`brokenChain`).
 */
export type ChainFault =
	| ({ readonly folder: string } & Exclude<MetaFault, { readonly kind: "metaFormat" }>)
	| { readonly kind: "brokenChain"; readonly folder: string }

/**
 * Why a draft cannot continue a schema's committed chain: a folder not named `<ordinal>_<name>` (`misnamed`), a
 * folder of the second the folder named before it, `previous`, names, two drafts on one chain (`forked`,
 * cli/committed.ts FolderPlace), a ChainFault, or a whole chain that does not reach snapshot.json's fingerprint
 * `snapshot`: no folder at all (`unreached`), or a newest folder reaching `reached` (`diverged`).
 */
export type ChainBreak =
	| { readonly kind: "misnamed"; readonly folder: string }
	| { readonly kind: "forked"; readonly folder: string; readonly previous: string }
	| ChainFault
	| { readonly kind: "unreached"; readonly snapshot: string }
	| {
			readonly kind: "diverged"
			readonly folder: string
			readonly reached: string
			readonly snapshot: string
	  }

/** The committed chain of the installation of key `key`, in `directory`, breaks at `fault`. */
export class ChainRefused extends Data.TaggedError("ChainRefused")<{
	readonly key: InstallationKey
	readonly directory: string
	readonly fault: ChainBreak
}> {
	override get message(): string {
		const fault = this.fault
		const directory = this.directory
		switch (fault.kind) {
			case "misnamed":
				return `${directory}/${fault.folder} is not named <ordinal>_<name>`
			case "forked":
				return `${directory}/${fault.folder} has the ordinal of ${fault.previous}: two migrations drafted on one chain, a fork`
			case "unreadableMeta":
			case "foreignMeta":
				return `${directory}/${fault.folder}/${metaFaultText(fault, this.key)}`
			case "brokenChain":
				return `${directory}/${fault.folder}/meta.json does not continue the committed chain: its source is not the previous folder's target`
			case "unreached":
				return `${directory}/snapshot.json is snapshot ${fault.snapshot}, but no migration folder reaches it`
			case "diverged":
				return `the newest migration ${fault.folder} reaches snapshot ${fault.reached}, but snapshot.json is ${fault.snapshot}; a draft continues the committed chain`
		}
	}
}

/**
 * Ordered roster `roster` of `schema` declares `earlier` before `later`, but the committed snapshot records the lower
 * code for `later` (ir/codes.ts RosterReordered). A stored code never changes meaning, so an ordered roster's order,
 * its comparison order, is its codes' order, and no draft can reorder it: a new handle goes after every handle declared
 * before it. An unordered roster (closed.unordered) has no order, so no declaration of it is refused.
 */
export class RosterReordered extends Data.TaggedError("RosterReordered")<{
	readonly key: InstallationKey
	readonly roster: string
	readonly earlier: string
	readonly later: string
}> {
	override get message(): string {
		return `roster ${this.roster} declares ${Formatter.format(this.earlier)} before ${Formatter.format(this.later)}, whose code in snapshot.json is lower`
	}
}

/**
 * `grizzle generate --custom` of `declared`, a schema nothing is committed of yet: a custom migration is a data step
 * over an installed schema, from its committed snapshot to itself, and before the schema's first migration there is
 * no installation to step on and no ledger to record it in, so the first folder of every chain is the schema's drafted
 * first migration.
 */
export class CustomBeforeInstall extends Data.TaggedError("CustomBeforeInstall")<{
	readonly key: InstallationKey
}> {
	override get message(): string {
		return `a custom migration steps on an installed schema, and nothing of ${this.key} is committed`
	}
}

/** The step of a draft the compiler refused: the workload, the schema's installation, the draft, or a custom folder. */
type DraftStep = "workload" | "schema" | "draft" | "custom"

const draftStepText: Readonly<Record<DraftStep, string>> = {
	workload: "a login's workload does not compile",
	schema: "the schema does not compile",
	draft: "the migration could not be drafted",
	custom: "the custom migration could not be created"
}

/** The compiler refused `step` of the draft of `schema`, for `error`. */
export class DraftRefused extends Data.TaggedError("DraftRefused")<{
	readonly key: InstallationKey
	readonly step: DraftStep
	readonly error: CompileError
}> {
	override get message(): string {
		return `${draftStepText[this.step]}: ${this.error.message}`
	}
}

const workloadPlaceText = (place: WorkloadPlace): string => {
	switch (place.kind) {
		case "login":
			return ""
		case "role":
			return ` for role ${place.role}`
		case "program":
			return ` at program ${place.program} of role ${place.role}`
	}
}

/**
 * The compiler refused the workload of login `login` of `schema` at `place`, for `error`: the served file generate would
 * write for it (adapter/served/compile.ts), which its application serves, does not compile.
 */
export class ServedRefused extends Data.TaggedError("ServedRefused")<{
	readonly key: InstallationKey
	readonly login: string
	readonly place: WorkloadPlace
	readonly error: ServedRefusal["error"]
}> {
	override get message(): string {
		return `login ${this.login}'s workload does not compile${workloadPlaceText(this.place)}: ${servedRefusalText(this.error)}`
	}
}

/** Why no served file can hold a workload ChangeSet: one reason's text, what is refused and what to change (served/
 * unserved.ts UnservedReason). */
const unservedReasonText = (reason: UnservedReason): string => {
	switch (reason.kind) {
		case "opaqueBinding":
			return `the bound value ${reason.name} has no canonical text a served file can hold: bind a value of a declared type, or make it a parameter`
		case "repeated":
			return `two array members ${reason.op} ${reason.relation} in two strata (slots ${reason.slots[0]} and ${reason.slots[1]}): a call's facts hold one array for each op and relation, so merge them into one member`
	}
}

/** A served workload's refusal as a person reads it: a CompileError's message, or every reason no call can serve. */
/** A part of a read the snapshot's live source does not decode, in words. */
const liveGapText = (gap: LiveGap): string => {
	switch (gap.kind) {
		case "table":
			return `table ${gap.table}`
		case "column":
			return `column ${gap.column} of table ${gap.table}`
	}
}

/** A relation write as a refusal names it (UnrecordedWrite): its kind, a whole deletion's equated fields and its `with`. */
const relationWriteText = (w: RelationWrite): string => {
	if (w.kind !== "delete") {
		return w.kind
	}
	const d = w.deletion
	const equaled = (
		fields: ReadonlyArray<{ readonly field: string; readonly value: string }>
	): string =>
		Arr.join(
			Arr.map(fields, (f) => `${f.field}=${f.value}`),
			","
		)
	return d.kind === "rows"
		? "delete rows"
		: `delete ${equaled(d.fields)} with ${Arr.join(
				Arr.map(d.with, (o) => `${o.relation}(${equaled(o.fields)})`),
				";"
			)}`
}

const servedRefusalText = (error: ServedRefusal["error"]): string => {
	switch (error._tag) {
		case "CompileError":
			return error.message
		case "UnservedMember":
			return `a ChangeSet no served file can hold: ${Arr.join(Arr.map(error.reasons, unservedReasonText), "; ")}`
		case "UncoveredRead":
			return `a read the installation's live source does not serve, so a watch of it would miss its changes or a migration: ${Arr.join(Arr.map(error.gaps, liveGapText), ", ")}`
		case "UnsourcedLogin":
			return `program ${error.read.program} of role ${error.read.role} is a live read, and the installation holds no live source to watch it by`
		case "UninstalledRole":
			return `role ${error.role} of login ${error.login} is not installed, so no served file of it can run`
		case "UnrecordedWrite":
			return `a ChangeSet of login ${error.login} writes what the installation records no served ChangeSet writing, and every served write was proved against the recorded ones alone (${Arr.join(
				Arr.map(
					error.relations,
					(r) => `${r.relation}: ${Arr.join(Arr.map(r.writes, relationWriteText), ", ")}`
				),
				"; "
			)})`
	}
}

/** Why a `grizzle` command stopped before the apply runner, or outside it. */
type CliReason =
	| ArgumentsRefused
	| MigrationNameRefused
	| DeclarationRefused
	| InstallationChoiceRefused
	| ConfigMissing
	| InstallationsUnloaded
	| ConfigUnloaded
	| ExportRefused
	| ConfigReadsGenerated
	| SettingRefused
	| SchemaEntryRefused
	| LoginEntryRefused
	| ConnectionRefused
	| ConnectionFailed
	| ConnectionEnvironmentRefused
	| TreeRefused
	| DirectoryUnkeyed
	| CommittedFilesRefused
	| SchemaClaimed
	| TreeUnread
	| FolderExists
	| StageUnwritten
	| PlacingFailed
	| FileTooLarge
	| MigrationsUnread
	| DraftInputUnread
	| SnapshotUnreadable
	| SnapshotFormat
	| MetaFormat
	| SnapshotForeign
	| ChainRefused
	| RosterReordered
	| CustomBeforeInstall
	| DraftRefused
	| ServedRefused

/** The stage each reason stops at. */
const stageOf: { readonly [Tag in CliReason["_tag"]]: CliStage } = {
	ArgumentsRefused: "usage",
	MigrationNameRefused: "usage",
	DeclarationRefused: "usage",
	InstallationChoiceRefused: "usage",
	ConfigMissing: "config",
	InstallationsUnloaded: "config",
	ConfigUnloaded: "config",
	ExportRefused: "config",
	ConfigReadsGenerated: "config",
	SettingRefused: "config",
	SchemaEntryRefused: "config",
	LoginEntryRefused: "config",
	ConnectionRefused: "config",
	ConnectionFailed: "config",
	ConnectionEnvironmentRefused: "environment",
	TreeRefused: "filesystem",
	DirectoryUnkeyed: "filesystem",
	CommittedFilesRefused: "filesystem",
	SchemaClaimed: "filesystem",
	TreeUnread: "filesystem",
	FolderExists: "filesystem",
	StageUnwritten: "filesystem",
	PlacingFailed: "filesystem",
	FileTooLarge: "generate",
	MigrationsUnread: "filesystem",
	DraftInputUnread: "filesystem",
	SnapshotUnreadable: "snapshot",
	SnapshotFormat: "format",
	MetaFormat: "format",
	SnapshotForeign: "snapshot",
	ChainRefused: "snapshot",
	RosterReordered: "codes",
	CustomBeforeInstall: "generate",
	DraftRefused: "generate",
	ServedRefused: "generate"
}

/** Where a reason that holds no compiler refusal was built: at no call site. */
const unsited: LocSite = { kind: "none" }

/**
 * The call site of the compiler's refusal a reason holds, thrown by a builder (Said) or returned by a compile, none
 * for a reason that holds none: what the command line shows beside the reason's message (renderedReason).
 */
const reasonSite = (reason: CliReason): LocSite => {
	switch (reason._tag) {
		case "ConfigUnloaded":
		case "InstallationsUnloaded":
			return reason.thrown.said.kind === "compileError" ? reason.thrown.said.site : unsited
		case "SchemaEntryRefused":
		case "LoginEntryRefused":
			return reason.fault.kind === "uncompiled" ? refusalSite(reason.fault.error) : unsited
		case "DraftRefused":
		case "SnapshotUnreadable":
			return refusalSite(reason.error)
		case "ServedRefused":
			return reason.error._tag === "CompileError" ? refusalSite(reason.error) : unsited
		case "ArgumentsRefused":
		case "MigrationNameRefused":
		case "DeclarationRefused":
		case "InstallationChoiceRefused":
		case "ConfigMissing":
		case "ExportRefused":
		case "ConfigReadsGenerated":
		case "SettingRefused":
		case "ConnectionRefused":
		case "ConnectionFailed":
		case "ConnectionEnvironmentRefused":
		case "TreeRefused":
		case "DirectoryUnkeyed":
		case "CommittedFilesRefused":
		case "SchemaClaimed":
		case "TreeUnread":
		case "FolderExists":
		case "StageUnwritten":
		case "PlacingFailed":
		case "FileTooLarge":
		case "MigrationsUnread":
		case "DraftInputUnread":
		case "SnapshotFormat":
		case "MetaFormat":
		case "SnapshotForeign":
		case "ChainRefused":
		case "RosterReordered":
		case "CustomBeforeInstall":
			return unsited
	}
}

/** The fix of a compiler's refusal of a schema, a login or a draft, whose message states what it refused. */
const compiled = cliFix.generate

/**
 * The fix of each reason, a function of its whole variant: the command line's table's (cliFix), or, where `grizzle
 * check` reports the same fault, the finding's own (refusalText, treeFinding, chainFinding), so the two commands tell
 * one fault one fix.
 */
const fixOf = (reason: CliReason): string => {
	switch (reason._tag) {
		case "ArgumentsRefused":
		case "MigrationNameRefused":
		case "DeclarationRefused":
		case "InstallationChoiceRefused":
			return cliFix.usage
		case "ConfigMissing":
			return cliFix.configFile
		case "InstallationsUnloaded":
		case "ConfigUnloaded":
			return cliFix.configLoad
		case "ExportRefused":
			return cliFix.export
		case "ConfigReadsGenerated":
			return cliFix.configReads
		case "SettingRefused":
			return cliFix.setting
		case "SchemaEntryRefused":
		case "LoginEntryRefused":
			return reason.fault.kind === "uncompiled" ? compiled : cliFix.installations
		case "ConnectionRefused":
		case "ConnectionFailed":
			return cliFix.connection
		case "ConnectionEnvironmentRefused":
			return cliFix.environment
		case "TreeRefused":
			return refusalText[treeFinding[reason.fault.kind]].fix
		case "DirectoryUnkeyed":
			return refusalText.strayInstallation.fix
		case "CommittedFilesRefused":
			return cliFix.findings
		case "SchemaClaimed":
			return cliFix.claimed
		case "TreeUnread":
		case "FolderExists":
		case "StageUnwritten":
		case "MigrationsUnread":
			return cliFix.filesystem
		case "PlacingFailed":
			return cliFix.placing
		case "FileTooLarge":
			return cliFix.fileSize
		case "DraftInputUnread":
			return cliFix.draftInput
		case "SnapshotUnreadable":
		case "SnapshotForeign":
			return refusalText.unreadableSnapshot.fix
		case "SnapshotFormat":
			return refusalText.snapshotFormat.fix
		case "MetaFormat":
			return refusalText.metaFormat.fix
		case "ChainRefused":
			return refusalText[chainFinding[reason.fault.kind]].fix
		case "RosterReordered":
			return cliFix.codes
		case "CustomBeforeInstall":
			return cliFix.customFirst
		case "DraftRefused":
			return compiled
		case "ServedRefused":
			return servedFix(reason.error)
	}
}

/** The fix of a served workload's refusal, by what no served file can hold. */
const servedFix = (error: ServedRefusal["error"]): string => {
	switch (error._tag) {
		case "CompileError":
		case "UnservedMember":
		case "UncoveredRead":
			return compiled
		case "UnsourcedLogin":
			return cliFix.unsourcedLogin
		case "UninstalledRole":
			return cliFix.uninstalledRole
		case "UnrecordedWrite":
			return cliFix.unrecordedWrite
	}
}

/**
 * A `grizzle` command stopped for `reason`, at the stage that reason stops at; its message names the stage, the
 * declared schema the reason concerns, if any, and the reason's own message.
 */
export class CliError extends Data.TaggedError("CliError")<{ readonly reason: CliReason }> {
	get stage(): CliStage {
		return stageOf[this.reason._tag]
	}

	/** What the operator does next, by the reason's whole variant (fixOf). */
	get fix(): string {
		return fixOf(this.reason)
	}

	/** The key of the installation the reason concerns: none for the command line, the configuration or the connection. */
	get key(): InstallationKey | undefined {
		const reason = this.reason
		switch (reason._tag) {
			case "ArgumentsRefused":
			case "MigrationNameRefused":
			case "DeclarationRefused":
			case "InstallationChoiceRefused":
			case "ConfigMissing":
			case "InstallationsUnloaded":
			case "ConfigUnloaded":
			case "ExportRefused":
			case "ConfigReadsGenerated":
			case "SettingRefused":
			case "SchemaEntryRefused":
			case "LoginEntryRefused":
			case "ConnectionRefused":
			case "ConnectionFailed":
			case "ConnectionEnvironmentRefused":
			case "MigrationsUnread":
			case "DraftInputUnread":
			case "CommittedFilesRefused":
				return undefined
			case "DirectoryUnkeyed":
				return undefined
			case "TreeRefused":
			case "SchemaClaimed":
			case "TreeUnread":
			case "FolderExists":
			case "StageUnwritten":
			case "PlacingFailed":
			case "FileTooLarge":
			case "SnapshotUnreadable":
			case "SnapshotFormat":
			case "MetaFormat":
			case "SnapshotForeign":
			case "ChainRefused":
			case "RosterReordered":
			case "CustomBeforeInstall":
			case "DraftRefused":
			case "ServedRefused":
				return reason.key
		}
	}

	override get message(): string {
		const key = this.key
		return `${this.stage === "usage" ? "usage error" : `refused at stage ${this.stage}`}${key === undefined ? "" : ` (installation ${key})`}: ${this.reason.message}`
	}
}

/**
 * A refusal's message with the call site of the compiler's refusal it holds beside it, by its path from the project
 * root `root`: what the command line prints of it, and what `grizzle check` reports of a compile it refuses.
 */
export const renderedReason = (e: CliError, root: string): string =>
	sitedText(e.message, reasonSite(e.reason), root)

/**
 * A refusal as the command line prints it: its message, with the call site of the compiler's refusal it holds beside
 * it, by its path from the project root `root` (renderedReason), and its fix beneath.
 */
export const cliErrorLines = (e: CliError, root: string): ReadonlyArray<string> => [
	`grizzle: ${renderedReason(e, root)}`,
	`fix: ${e.fix}`
]

/** The CliError of `reason`. */
export const cliError = (reason: CliReason): CliError => new CliError({ reason })
