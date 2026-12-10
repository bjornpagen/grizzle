import { Array as Arr, Data, Formatter, Option, Redacted, Result, String as Str } from "effect"
import { readHost } from "#adapter/engine.ts"
import {
	type ConnectionEnvironmentRefused,
	type SettingFault as ConnectionSettingFault,
	settingFaultText
} from "#adapter/errors/failures.ts"
import { type MetaFault, metaFaultText } from "#adapter/migrate/errors.ts"
import type { ServedRefusal } from "#adapter/served/compile.ts"
import type { CheckFinding } from "#cli/files-check.ts"
import type { LoginFileKind } from "#cli/files.ts"
import type { DeclarationRefused } from "#cli/renames.ts"
import type { RelationWrite, WorkloadPlace } from "#compiler/plan/change.ts"
import type { CompileError, RecordedFormat, Site } from "#compiler/plan/common.ts"
import {
	compileReasonText,
	formatRefusal,
	isCompileError,
	manifestFileName,
	maxMigrationNameLength,
	maxRolePrefixBytes,
	metaFileName,
	nominal,
	recordedFormatText,
	refusalSite,
	siteText,
	snapshotFileName
} from "#compiler/plan/migrate.ts"
import type { UnservedReason } from "#compiler/plan/migration.ts"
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
 *   or none (core/format.ts formatOf), which no grizzle converts: the installation is purged and drafted afresh;
 * - `codes`: a roster declares its handles out of the order of the codes the committed snapshot records for them, so
 *   no draft could keep every stored code's meaning;
 * - `generate`: the compiler refused the schema, its logins' workloads or the draft, or a login's served workload.
 *
 * The stage says where the command stopped; what the operator does next follows from the reason (CliFix), since one
 * stage stops for reasons whose fixes differ.
 *
 * Every refusal happens before anything is written: a generate writes no folder of any schema until every configured
 * schema has drafted, and an apply hands nothing to the runner until every schema's directory reads.
 *
 * A failure underneath is grizzle's own classified value where it is one (a CompileError); a foreign value is held as
 * a Thrown: what importing the configuration file threw, or the platform's file system failure, and what the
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
 * What the operator does about a reason, as the fix line beneath it says (cli/refusals.ts cliFix): `own` for a reason
 * that states its own fix in its message, the configuration's and the compiler's, beneath which no line is printed.
 */
export type CliFix =
	| "own"
	| "usage"
	| "environment"
	| "filesystem"
	| "snapshot"
	| "format"
	| "codes"
	| "generate"
	| "fileSize"
	| "draftInput"

/**
 * The operating system's error code a file system failure carries, as a refusal names it, or nothing. The failure is
 * the platform's, an Error whose own cause is the operating system's error; Effect's PlatformError is one, an unstable
 * API a reason does not name.
 */
const codeOf = (failure: Error): string => {
	const os = failure.cause
	return Error.isError(os) && "code" in os && typeof os.code === "string" ? ` (${os.code})` : ""
}

declare const thrownBrand: unique symbol

/**
 * What a refusal states of a thrown value, as values (saidOf): a CompileError a builder threw by its message (its reason,
 * location and sentence) and where it was built, its call site unread (core/errors.ts refusalSite); any other Error by its name and message; an Error whose name or message throws when read, or
 * is no text, as unreadable; and a value that is no Error by nothing of its content, which is data, not a message, and
 * may hold a credential. A Redacted value an Error's message interpolates reads as its own rendering, `<redacted>`.
 */
export type Said =
	| { readonly kind: "compileError"; readonly message: string; readonly site: Site }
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

/** The directory of an absolute file: the path before its last `/`. */
const directoryOf = (file: string): string =>
	Str.slice(
		0,
		Option.getOrElse(Str.lastIndexOf("/")(file), () => 0)
	)(file)

/**
 * A Said as the refusal of the configuration file `file` states it to a person: as saidText, and a CompileError's call
 * site beside it, its file by its path from the project root, the file's directory (siteText), where the builder that
 * refused was called. The site is the shell's alone: nothing grizzle records names one (core/loc.ts formatLoc).
 */
const saidAt = (said: Said, file: string): string => {
	const site = said.kind === "compileError" ? siteText(said.site, directoryOf(file)) : undefined
	return site === undefined ? saidText(said) : `${saidText(said)} (${site})`
}

/**
 * An installation as a refusal names it, and `--schema` chooses it: its declared name, with its PostgreSQL schema when
 * the two differ.
 */
export type SchemaNames = { readonly declared: string; readonly ident: string }

/** `schemas` as a refusal lists them, `none` for none. */
const schemaListText = (schemas: ReadonlyArray<SchemaNames>): string =>
	Arr.match(schemas, {
		onEmpty: () => "none",
		onNonEmpty: (listed) =>
			Arr.join(
				Arr.map(listed, (s) =>
					s.declared === s.ident ? s.declared : `${s.declared} (${s.ident})`
				),
				", "
			)
	})

/**
 * The commands of the command line, in the usage's order: the one list of them, which the parse reads a command line's
 * first word against (args.ts parseArgs) and a refusal of any other word names.
 */
export const commandNames = [
	"generate",
	"draft-key",
	"check",
	"migrate",
	"drift",
	"names",
	"roles",
	"uninstall"
] as const
export type CommandName = (typeof commandNames)[number]

/**
 * The flags of `grizzle generate`: its switches, the flags that take a value once, and the flags that take one each
 * time they are given, a declaration each (renames.ts): a rename, a drop, or a data step's write. `--phases`, the one switch `grizzle check` takes too, reports
 * the run's phases on stderr (phases.ts).
 */
export const generateFlags = {
	switches: ["custom", "phases"],
	valued: ["name", "schema"],
	repeated: ["rename", "drop", "writes"]
} as const
export type SwitchFlag = (typeof generateFlags.switches)[number]
export type ValuedFlag = (typeof generateFlags.valued)[number]
export type RepeatedFlag = (typeof generateFlags.repeated)[number]
type Flag = SwitchFlag | ValuedFlag

/** The flags a command takes, each one of generate's: switches, flags that take a value once, and flags that take one each time. */
interface Flags {
	readonly switches: ReadonlyArray<SwitchFlag>
	readonly valued: ReadonlyArray<ValuedFlag>
	readonly repeated: ReadonlyArray<RepeatedFlag>
}

/** The flag of the commands over the committed files: `--schema`, which chooses one committed installation. */
const deployFlags: Flags = { switches: [], valued: ["schema"], repeated: [] }

/**
 * The flags each command takes, keyed by the command, which the parse admits (args.ts scan) and a refusal of any other
 * option names: generate's, which draft-key takes exactly, as it digests the draft they ask for (draft-inputs.ts);
 * `--phases` alone for check; and `--schema` alone for the commands that only read the committed files.
 */
export const commandFlags: { readonly [C in CommandName]: Flags } = {
	generate: generateFlags,
	"draft-key": generateFlags,
	check: { switches: ["phases"], valued: [], repeated: [] },
	migrate: deployFlags,
	drift: deployFlags,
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
	| { readonly kind: "unnamedCustom" }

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
				return "grizzle generate --custom needs --name: a custom migration is named by its data step"
		}
	}
}

/** The migration name `--name` gives, `migration`, is not of a folder name's shape (args.ts). */
export class MigrationNameRefused extends Data.TaggedError("MigrationNameRefused")<{
	readonly migration: string
}> {
	override get message(): string {
		return `migration name ${Formatter.format(this.migration)} is not lowercase ASCII letters and digits joined by _ or -, at most ${maxMigrationNameLength} characters`
	}
}

/**
 * Where `--schema` chooses from: the configuration's schemas, for the commands that compile them, or the installations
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
 * What one installation's alone, without `--schema` among several, is: a custom migration, a draft's declared renames,
 * drops and writes, each a configured schema's; or an uninstall, which drops one committed installation.
 */
const oneOnly: {
	readonly [By in "custom" | "declarations" | "uninstall"]: {
		readonly from: ChoiceSource
		readonly what: string
	}
} = {
	custom: { from: "configuration", what: "a custom migration is a folder of one schema" },
	declarations: { from: "configuration", what: "--rename and --drop declare one schema's changes" },
	uninstall: { from: "migrations", what: "grizzle uninstall drops one installation" }
}

/**
 * The installations a command applies to cannot be chosen from `from`: `--schema` given while it holds one,
 * `--schema` naming none of its `schemas`, or, while it holds several, a command of one installation's (oneOnly)
 * without `--schema`.
 */
type SchemaChoiceFault =
	| { readonly kind: "single"; readonly from: ChoiceSource }
	| {
			readonly kind: "unknown"
			readonly from: ChoiceSource
			readonly named: string
			readonly schemas: ReadonlyArray<SchemaNames>
	  }
	| {
			readonly kind: "unchosen"
			readonly by: keyof typeof oneOnly
			readonly schemas: ReadonlyArray<SchemaNames>
	  }

export class SchemaChoiceRefused extends Data.TaggedError("SchemaChoiceRefused")<{
	readonly fault: SchemaChoiceFault
}> {
	override get message(): string {
		const fault = this.fault
		switch (fault.kind) {
			case "single":
				return `--schema is accepted only when ${choiceWords[fault.from].several}`
			case "unknown":
				return `--schema ${fault.named} names no ${choiceWords[fault.from].one}; ${choiceWords[fault.from].listed} ${schemaListText(fault.schemas)}`
			case "unchosen": {
				const only = oneOnly[fault.by]
				return `${only.what}, and ${choiceWords[only.from].listed} ${schemaListText(fault.schemas)}; name one with --schema`
			}
		}
	}
}

/** The configuration file the command names, `file`, does not exist. */
export class ConfigMissing extends Data.TaggedError("ConfigMissing")<{
	readonly file: string
}> {
	override get message(): string {
		return `${this.file} does not exist; name the configuration file as the command's argument, absolute or relative to the directory grizzle runs in`
	}
}

/** The configuration file `file` could not be imported: `thrown` is what its import, or the file system, threw. */
export class ConfigUnloaded extends Data.TaggedError("ConfigUnloaded")<{
	readonly file: string
	readonly thrown: Thrown
}> {
	override get message(): string {
		return `${this.file} failed to load: ${saidAt(this.thrown.said, this.file)}`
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
		return `the installations of ${this.file} failed to load: ${saidAt(this.thrown.said, this.file)}`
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
		return `${this.file} imports files grizzle generate writes in ${this.migrations}: ${Arr.join(this.read, ", ")}; a configuration that reads them cannot load once generate rewrites them, so import none from any module the configuration reaches, and import a login's served file from the running application's entry alone`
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
				return `${this.file} has no default export; export the configuration as default`
			case "notAnObject":
				return `the default export of ${this.file} must be a configuration object`
			case "notDefined":
				return `the default export of ${this.file} must be built by defineConfig, imported from @bjornpagen/grizzle: export default defineConfig({ installations: () => import("..."), migrations: "...", rolePrefixBytes: 0, connection })`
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
	"connection"
] as const

/**
 * The settings whose value the configuration reads itself, and the installations module's two exports; `connection` is
 * a function migrate and drift call and check the result of, so the configuration refuses only a connection that is no
 * function.
 */
type ReadSetting = "installations" | "schemas" | "logins" | "migrations" | "rolePrefixBytes"

const malformedSettingText: Readonly<Record<ReadSetting, string>> = {
	installations:
		'installations must be a function importing the module that exports the configuration\'s schemas and logins: installations: () => import("./src/installations.ts")',
	schemas:
		"the installations module's schemas must be a nonempty list of the declared schema values to migrate",
	logins:
		"the installations module's logins must be a list of the login values whose roles the migrations install, and whose workloads plan its indexes",
	migrations:
		"migrations must be a nonempty path of the migrations directory, absolute or relative to the configuration file's directory",
	rolePrefixBytes: `rolePrefixBytes must be an integer from 0 to ${maxRolePrefixBytes}: the bytes of the longest role prefix an installation of the configuration is under, 0 where none is under one`
}

/**
 * A setting no configuration has (`unknown`), one whose value is not of its kind (`malformed`), or the connection
 * not given as an Effect (`unconnected`).
 */
type SettingFault =
	| { readonly kind: "unknown"; readonly setting: string }
	| { readonly kind: "malformed"; readonly setting: ReadSetting }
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
			readonly name: string
			readonly other: string
			readonly ident: string
	  }

export class SchemaEntryRefused extends Data.TaggedError("SchemaEntryRefused")<{
	readonly index: number
	readonly fault: SchemaEntryFault
}> {
	override get message(): string {
		const at = `schemas[${this.index}]`
		const fault = this.fault
		switch (fault.kind) {
			case "notBuilt":
				return `${at} is not a schema value built by schema(...) or schema.extend(...)`
			case "uncompiled":
				return `${at} does not compile: ${fault.error.message}`
			case "shared":
				return `${at} (${fault.name}) and ${fault.other} both install a level in the PostgreSQL schema ${fault.ident}; each PostgreSQL schema is one installation's: an installation is listed once, by its top level, which installs every level below it in one migrations directory, snapshot and ledger, and no level of one is named as a level of another`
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
	readonly index: number
	readonly fault: LoginEntryFault
}> {
	override get message(): string {
		const at = `logins[${this.index}]`
		const fault = this.fault
		switch (fault.kind) {
			case "notBuilt":
				return `${at} is not a login value built by login(...)`
			case "uncompiled":
				return `${at} does not compile: ${fault.error.message}`
			case "unlisted":
				return `${at} (${fault.login}) is over schema ${fault.declared}, which schemas does not list; a login is installed with its schema`
			case "otherVersion":
				return `${at} (${fault.login}) is over another version of schema ${fault.declared} than the one schemas lists; a login must be built over the configured schema value`
			case "nameTaken":
				return `${at} (${fault.login}) names ${fault.name}, one name with ${holderText(fault.holder)} of schema ${fault.declared}; logins and roles of one schema have names that convert apart, their PostgreSQL roles being <schema>__<name>, so rename one of them`
			case "roleTooLong":
				return `${at} (${fault.login}): the PostgreSQL role of ${holderText(fault.holder)}, ${fault.role}, takes ${fault.bytes} bytes under a role prefix of ${fault.prefixBytes} bytes (<prefix>__${fault.role}, rolePrefixBytes), past PostgreSQL's ${fault.limit}, which would cut it short; shorten its name or its schema's, or the prefix`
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
		return `connection failed with ${saidText(this.thrown.said)}; it must yield where grizzle migrate and grizzle drift connect`
	}
}

/**
 * The migrations directory of `schema` holds what no generator writes: `directory`, its directory, is no directory; it
 * holds `entry`, neither a snapshot file, the served directory nor a migration folder; its served directory or its
 * openapi directory, `directory`, holds `entry`, a file of none of the names `named`, those of the login files generate
 * writes there (files.ts loginFiles); it holds one of the snapshot's two files, `present`, without the other,
 * `missing`, which generate writes together; the migration folder at `folder` has no meta.json, or holds `entry`,
 * which is no file; or its file `file` holds bytes that are no UTF-8 (adapter/boundary/files.ts NotUtf8).
 */
type TreeFault =
	| { readonly kind: "notDirectory"; readonly directory: string }
	| { readonly kind: "strayEntry"; readonly directory: string; readonly entry: string }
	| {
			readonly kind: "strayServed" | "strayDocument"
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
	readonly declared: string
	readonly fault: TreeFault
}> {
	override get message(): string {
		const fault = this.fault
		switch (fault.kind) {
			case "notDirectory":
				return `${fault.directory} is not a directory; it is schema ${this.declared}'s migrations directory`
			case "strayEntry":
				return `${fault.directory} holds ${fault.entry}, which is neither ${snapshotFileName}, ${manifestFileName}, the served directory, the openapi directory nor a migration folder`
			case "strayServed":
				return `${fault.directory} holds ${fault.entry}, which is no file named ${Arr.join(fault.named, " or ")}; grizzle generate writes one served file and its served module's three files per login`
			case "strayDocument":
				return `${fault.directory} holds ${fault.entry}, which is no file named ${Arr.join(fault.named, " or ")}; grizzle generate writes one OpenAPI document per login`
			case "halfSnapshot":
				return `${fault.directory} holds ${fault.present} without ${fault.missing}; grizzle generate writes the two together, so restore ${fault.missing} from version control`
			case "unsnapshotted":
				return `${fault.directory} holds migration folders but neither ${snapshotFileName} nor ${manifestFileName}; grizzle generate writes them with the folders, so restore them from version control`
			case "noMeta":
				return `migration folder ${fault.folder} has no ${metaFileName}; every drafted folder has one`
			case "notAFile":
				return `migration folder ${fault.folder} holds ${fault.entry}, which is not a file; a folder holds meta.json and its NN-<phase>.sql files`
			case "brokenParts":
				return `${fault.directory} holds parts of ${fault.file} that lay out no file grizzle generate writes: a file in parts is its parts numbered from 1 with none missing, at least two, and no whole ${fault.file} beside them, so restore them from version control`
			case "notUtf8":
				return `${fault.file} is not UTF-8 text; every file of a migrations directory is, so restore it from version control`
		}
	}
}

/**
 * The migrations directory holds `directory`, the installation of schema `declared` in PostgreSQL schema `ident`, which
 * installation `by` records as abandoned in its first migration: a schema renamed in code, whose rows' loss its new
 * name's first draft decided. It is never migrated again, so migrate and drift, which read its folders as a target,
 * refuse it (committed.ts unabandoned); uninstalling it where it is installed and deleting its directory accepts the
 * loss.
 */
export class AbandonedInstallation extends Data.TaggedError("AbandonedInstallation")<{
	readonly directory: string
	readonly declared: string
	readonly ident: string
	readonly by: string
}> {
	override get message(): string {
		return `${this.directory} holds the migrations of schema ${this.declared}, which ${this.by}'s first migration records as abandoned; run grizzle uninstall <config> --schema ${this.ident} where it is installed, then delete the directory: the loss of its rows was decided when ${this.by} was drafted, and it is never migrated again`
	}
}

/**
 * The migrations directory holds `directory`, the installation of schema `declared`, a level of which is installed in
 * the PostgreSQL schema `schema`, which a level of the installation `other` the directory holds before it is installed
 * in too. Each PostgreSQL schema is one installation's, so the commands over the committed files refuse the directory
 * (committed.ts committedInstallations): no uninstall could tell whose that schema's objects are.
 */
export class SchemaClaimed extends Data.TaggedError("SchemaClaimed")<{
	readonly directory: string
	readonly declared: string
	readonly schema: string
	readonly other: string
}> {
	override get message(): string {
		return `${this.directory} installs a level of schema ${this.declared} in the PostgreSQL schema ${this.schema}, which a level of ${this.other} is installed in too; each PostgreSQL schema is one installation's: delete the directory of the installation no database holds, or restore the migrations directory from version control`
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

/** The migrations directory of `schema`, `directory`, could not be read, for `cause`. */
export class TreeUnread extends Data.TaggedError("TreeUnread")<{
	readonly declared: string
	readonly directory: string
	readonly cause: Error
}> {
	override get message(): string {
		return `${this.directory} could not be read${codeOf(this.cause)}`
	}
}

/** A drafted folder of `schema` would be written at `path`, which exists: a migration folder is never overwritten. */
export class FolderExists extends Data.TaggedError("FolderExists")<{
	readonly declared: string
	readonly path: string
}> {
	override get message(): string {
		return `${this.path} already exists; a migration folder is never overwritten`
	}
}

/** The migration folder `folder` of `schema` could not be written, for `cause`. */
export class FolderUnwritten extends Data.TaggedError("FolderUnwritten")<{
	readonly declared: string
	readonly folder: string
	readonly cause: Error
}> {
	override get message(): string {
		return `migration folder ${this.folder} could not be written${codeOf(this.cause)}`
	}
}

/** The snapshot's files of `schema`, snapshot.json and manifest.json, could not be written, for `cause`. */
export class SnapshotUnwritten extends Data.TaggedError("SnapshotUnwritten")<{
	readonly declared: string
	readonly cause: Error
}> {
	override get message(): string {
		return `${snapshotFileName} and ${manifestFileName} of ${this.declared} could not be written${codeOf(this.cause)}`
	}
}

/**
 * A file of `schema` generate would write, `file` in its migrations directory, holds `bytes` bytes, past `bound`
 * (cli/files.ts generatedFileMaxBytes, GitHub's warning size): an application imports it whole by its path, so generate
 * lays it out in no parts, and refuses it before writing anything.
 */
export class FileTooLarge extends Data.TaggedError("FileTooLarge")<{
	readonly declared: string
	readonly file: string
	readonly bytes: number
	readonly bound: number
}> {
	override get message(): string {
		return `${this.file} would hold ${String(this.bytes)} bytes, past the ${String(this.bound)} GitHub warns at; an application imports it whole by its path, so grizzle lays it out in no parts`
	}
}

/** The served files of `schema` could not be written or removed, for `cause`. */
export class ServedUnwritten extends Data.TaggedError("ServedUnwritten")<{
	readonly declared: string
	readonly kind: LoginFileKind
	readonly cause: Error
}> {
	override get message(): string {
		return `the ${this.kind === "openapi" ? "OpenAPI documents" : "served files"} of ${this.declared} could not be written${codeOf(this.cause)}`
	}
}

/**
 * The migrations directory, `directory`, could not be listed as a command started (files.ts listMigrations), or read
 * for the schemas a first draft abandons, for `cause`; it concerns no one schema.
 */
export class MigrationsUnread extends Data.TaggedError("MigrationsUnread")<{
	readonly directory: string
	readonly cause: Error
}> {
	override get message(): string {
		return `${this.directory} could not be read${codeOf(this.cause)}`
	}
}

/**
 * An input of the draft `grizzle draft-key` digests, of the roster's member `input` (draft-inputs.ts), could not be read,
 * for `cause`.
 */
export class DraftInputUnread extends Data.TaggedError("DraftInputUnread")<{
	readonly input: string
	readonly cause: Error
}> {
	override get message(): string {
		return `the draft's ${this.input} input could not be read: ${this.cause.message}${codeOf(this.cause)}`
	}
}

/** The snapshot.json and manifest.json of `schema` in `directory` do not decode as a snapshot, for `error`. */
export class SnapshotUnreadable extends Data.TaggedError("SnapshotUnreadable")<{
	readonly declared: string
	readonly directory: string
	readonly error: CompileError
}> {
	override get message(): string {
		return `${this.directory}/${snapshotFileName} and ${manifestFileName} are not a snapshot the generator wrote: ${compileReasonText(this.error.reason)}`
	}
}

/**
 * The snapshot.json of `schema` in `directory` records another format than this grizzle's, `expected`, or none:
 * `recorded`, what it records (build.ts joinedSnapshot, ArtifactFormat). Nothing else of the pair is read, and no
 * grizzle converts it: the installation is drafted afresh (core/format.ts formatRefusal).
 */
export class SnapshotFormat extends Data.TaggedError("SnapshotFormat")<{
	readonly declared: string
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
	readonly declared: string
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
 * The snapshot.json in `directory` is the snapshot of another schema: of the declared schema `found.schemaName` in the
 * PostgreSQL schema `found.schema`, not of `schema` in `ident`.
 */
export class SnapshotForeign extends Data.TaggedError("SnapshotForeign")<{
	readonly declared: string
	readonly ident: string
	readonly directory: string
	readonly found: { readonly schemaName: string; readonly schema: string }
}> {
	override get message(): string {
		return `${this.directory}/snapshot.json is the snapshot of schema ${this.found.schemaName} in PostgreSQL schema ${this.found.schema}, not of ${this.declared} in ${this.ident}`
	}
}

/**
 * What breaks a schema's committed chain besides a folder's name (cli/committed.ts committedChain): a folder whose
 * meta.json does not read or is another schema's, as the one judge of a meta.json says (adapter/migrate/input.ts
 * ownMeta; one of another format is MetaFormat, refused at its own stage first), and the first folder named
 * `<YYYYMMDDHHMMSS>_<name>` whose source is not its predecessor's target, the empty snapshot's for the first
 * (`brokenChain`).
 */
export type ChainFault =
	| ({ readonly folder: string } & Exclude<MetaFault, { readonly kind: "metaFormat" }>)
	| { readonly kind: "brokenChain"; readonly folder: string }

/**
 * Why a draft cannot continue a schema's committed chain: a folder not named `<YYYYMMDDHHMMSS>_<name>` (`misnamed`), a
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

/** The committed chain of `schema`, its root `root` installed in `ident`, in `directory`, breaks at `fault`. */
export class ChainRefused extends Data.TaggedError("ChainRefused")<{
	readonly declared: string
	readonly root: string
	readonly ident: string
	readonly directory: string
	readonly fault: ChainBreak
}> {
	override get message(): string {
		const fault = this.fault
		const directory = this.directory
		switch (fault.kind) {
			case "misnamed":
				return `${directory}/${fault.folder} is not named <YYYYMMDDHHMMSS>_<name>`
			case "forked":
				return `${directory}/${fault.folder} has the timestamp of ${fault.previous}: two migrations drafted on one chain, a fork; keep one, and draft the other's change again after it`
			case "unreadableMeta":
			case "foreignMeta":
				return `${directory}/${fault.folder}/${metaFaultText(fault, { schemaName: this.root, schema: this.ident })}`
			case "brokenChain":
				return `${directory}/${fault.folder}/meta.json does not continue the committed chain: its source is not the previous folder's target; restore it from version control`
			case "unreached":
				return `${directory}/snapshot.json is snapshot ${fault.snapshot}, but no migration folder reaches it; restore the folders or the snapshot from version control`
			case "diverged":
				return `the newest migration ${fault.folder} reaches snapshot ${fault.reached}, but snapshot.json is ${fault.snapshot}; a draft must continue the committed chain, so restore the matching snapshot.json or folder from version control`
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
	readonly declared: string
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
	readonly declared: string
}> {
	override get message(): string {
		return `a custom migration steps on an installed schema, and nothing of ${this.declared} is committed: draft its first migration first (grizzle generate)`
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
	readonly declared: string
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
	readonly declared: string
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
			return `program ${error.read.program} of role ${error.read.role} is a live read, and the installation holds no live source to watch it by: run grizzle generate and grizzle migrate with the login's workload`
		case "UninstalledRole":
			return `role ${error.role} of login ${error.login} is not installed, so no served file of it can run: list the login with the role in the configuration's logins and run grizzle generate`
		case "UnrecordedWrite":
			return `a ChangeSet of login ${error.login} writes what the installation records no served ChangeSet writing, and every served write was proved against the recorded ones alone (${Arr.join(
				Arr.map(
					error.relations,
					(r) => `${r.relation}: ${Arr.join(Arr.map(r.writes, relationWriteText), ", ")}`
				),
				"; "
			)}): list the ChangeSet in the login's workload and run grizzle generate`
	}
}

/** Why a `grizzle` command stopped before the apply runner, or outside it. */
type CliReason =
	| ArgumentsRefused
	| MigrationNameRefused
	| DeclarationRefused
	| SchemaChoiceRefused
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
	| AbandonedInstallation
	| CommittedFilesRefused
	| SchemaClaimed
	| TreeUnread
	| FolderExists
	| FolderUnwritten
	| SnapshotUnwritten
	| ServedUnwritten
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
	SchemaChoiceRefused: "usage",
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
	AbandonedInstallation: "filesystem",
	CommittedFilesRefused: "filesystem",
	SchemaClaimed: "filesystem",
	TreeUnread: "filesystem",
	FolderExists: "filesystem",
	FolderUnwritten: "filesystem",
	SnapshotUnwritten: "filesystem",
	ServedUnwritten: "filesystem",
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

/** The fix of each reason (CliFix), by what it found, never by the stage it stops at alone. */
const fixOf: { readonly [Tag in CliReason["_tag"]]: CliFix } = {
	ArgumentsRefused: "usage",
	MigrationNameRefused: "usage",
	DeclarationRefused: "usage",
	SchemaChoiceRefused: "usage",
	ConfigMissing: "own",
	InstallationsUnloaded: "own",
	ConfigUnloaded: "own",
	ExportRefused: "own",
	ConfigReadsGenerated: "own",
	SettingRefused: "own",
	SchemaEntryRefused: "own",
	LoginEntryRefused: "own",
	ConnectionRefused: "own",
	ConnectionFailed: "own",
	ConnectionEnvironmentRefused: "environment",
	TreeRefused: "filesystem",
	AbandonedInstallation: "filesystem",
	CommittedFilesRefused: "own",
	SchemaClaimed: "filesystem",
	TreeUnread: "filesystem",
	FolderExists: "filesystem",
	FolderUnwritten: "filesystem",
	SnapshotUnwritten: "filesystem",
	ServedUnwritten: "filesystem",
	FileTooLarge: "fileSize",
	MigrationsUnread: "filesystem",
	DraftInputUnread: "draftInput",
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

/**
 * A `grizzle` command stopped for `reason`, at the stage that reason stops at; its message names the stage, the
 * declared schema the reason concerns, if any, and the reason's own message.
 */
export class CliError extends Data.TaggedError("CliError")<{ readonly reason: CliReason }> {
	get stage(): CliStage {
		return stageOf[this.reason._tag]
	}

	/** What the operator does next, by the reason (CliFix). */
	get fix(): CliFix {
		return fixOf[this.reason._tag]
	}

	/** The declared schema the reason concerns: none for the command line, the configuration or the connection. */
	get declared(): string | undefined {
		const reason = this.reason
		switch (reason._tag) {
			case "ArgumentsRefused":
			case "MigrationNameRefused":
			case "DeclarationRefused":
			case "SchemaChoiceRefused":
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
			case "TreeRefused":
			case "AbandonedInstallation":
			case "SchemaClaimed":
			case "TreeUnread":
			case "FolderExists":
			case "FolderUnwritten":
			case "SnapshotUnwritten":
			case "ServedUnwritten":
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
				return reason.declared
		}
	}

	override get message(): string {
		const schema = this.declared
		return `${this.stage === "usage" ? "usage error" : `refused at stage ${this.stage}`}${schema === undefined ? "" : ` (schema ${schema})`}: ${this.reason.message}`
	}
}

/** The CliError of `reason`. */
export const cliError = (reason: CliReason): CliError => new CliError({ reason })
