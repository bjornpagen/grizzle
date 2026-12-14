import {
	Array as Arr,
	Effect,
	Option,
	Path,
	Predicate,
	Record as Rec,
	Result,
	String as Str
} from "effect"
import { definedConfig } from "#adapter/config/define.ts"
import { readHost } from "#adapter/engine.ts"
import type { GrizzleConfig } from "#adapter/types/config.ts"
import {
	type CliError,
	ConfigReadsGenerated,
	configSettings,
	ExportRefused,
	cliError,
	SettingRefused
} from "#cli/errors.ts"
import {
	type InstallationKey,
	parseInstallationKey,
	parsePlanAdvice,
	parseRolePrefixBound,
	type PlanAdvice,
	readCaller,
	type RolePrefixBound
} from "#compiler/plan/migrate.ts"

/**
 * The configuration file: what the command line manages, a lean config.
 *
 * Every command names its configuration file as its one argument (args.ts), grizzle.config.ts by convention; no
 * command reads a file it does not name. Node runs it as TypeScript, as it runs every grizzle source, and its default
 * export is the configuration (adapter/types/config.ts), always built by defineConfig (adapter/config/define.ts),
 * imported from the package root:
 *
 *     import * as g from "@bjornpagen/grizzle"
 *     import { connection } from "./src/connection.ts"
 *
 *     export default g.defineConfig({
 *         installations: { app: () => import("./src/installations.ts") }, migrations: "migrations", rolePrefixBytes: 0,
 *         planAdvice: "pinned", connection
 *     })
 *
 * - `installations`: each installation under its key (core/identity.ts InstallationKey), the import of the module that
 *   exports its `schema` and `logins` (adapter/types/config.ts InstallationModule), which only the commands that compile
 *   them call (installations.ts): the configuration module imports no schema, so the commands that apply what generate
 *   committed load none. A configuration that declares none is refused by name.
 * - `migrations`: the migrations directory, absolute or relative to the configuration file's directory.
 * - `rolePrefixBytes`: the bytes of the longest role prefix an installation of the configuration is under, 0 where
 *   none is (core/identity.ts RolePrefixBound). A login or role whose PostgreSQL role would pass PostgreSQL's 63 bytes
 *   under a prefix of that length (core/identity.ts longestRoleBytes) is refused by name, its role, its bytes and the
 *   limit, before any command writes anything; and the connection's role prefix is held to it (connection.ts).
 * - `planAdvice`: whether the database has pg_plan_advice, `"pinned"` or `"absent"` (core/advice.ts PlanAdvice), stated
 *   and never defaulted: the installations generate drafts and the advice every command sets follow it.
 * - `connection`: the Effect that yields where `grizzle migrate`, `grizzle drift`, `grizzle roles` and `grizzle
 *   uninstall` connect (connection.ts). It is kept as given and run only by them: generate, check and names never run
 *   it, and the configuration refuses only its absence.
 *
 * A plain object is refused with the fix, to wrap it in defineConfig: the connection's and its password's requirements
 * and error channels exist only in their types, which defineConfig's signature checks. Every setting is required and nothing else is
 * configurable: an unknown key is refused, so a misspelt one is never ignored. The default export is checked here
 * before any command runs, and nothing of its installations is imported: only generate, check and draft-key import and
 * read them (installations.ts).
 */
/**
 * The configuration file as the bin imported it: its path, its default export, which resolveConfig checks, and every
 * file module its import loaded and the import of its installations loads, absolute, its own first (main.ts configAt):
 * what a draft's configuration is (draft-inputs.ts). A test that hands the command line a configuration's value
 * imports none.
 */
export interface ConfigFile {
	readonly file: string
	readonly value: unknown
	/** Every file module loaded since the configuration's import began, its installations' once a command imported them. */
	readonly closure: () => ReadonlyArray<string>
}

/** An installation the configuration declares: its key, its migrations directory `<migrations>/<key>`, and the import
 * of its module (adapter/types/config.ts InstallationModule). */
export interface ConfiguredKey {
	readonly key: InstallationKey
	readonly directory: string
	readonly load: () => Promise<unknown>
}

export interface ResolvedConfig {
	/** The configuration file and its directory. */
	readonly file: string
	readonly directory: string
	/** The migrations directory, absolute. */
	readonly migrations: string
	/** The longest role prefix an installation is under (core/identity.ts RolePrefixBound). */
	readonly rolePrefixBytes: RolePrefixBound
	/** Whether the configuration's database has pg_plan_advice (core/advice.ts PlanAdvice). */
	readonly planAdvice: PlanAdvice
	/**
	 * The configuration's installations, each by its key (core/identity.ts InstallationKey), declared as its entry's key
	 * in `installations` and never derived from a level, in the order the configuration lists them, with the import of
	 * its module, which only the commands that compile it call (installations.ts), and its migrations directory,
	 * `<migrations>/<key>`.
	 */
	readonly installations: Arr.NonEmptyReadonlyArray<ConfiguredKey>
	/**
	 * The configuration's connection as given, an Effect only `grizzle migrate`, `grizzle drift`, `grizzle roles` and
	 * `grizzle uninstall` run, and check what it yields (connection.ts).
	 */
	readonly connection: GrizzleConfig["connection"]
}

/** Refuses a setting of a configuration, its own keys `keys`, that no configuration has. */
const onlyKeys = (keys: ReadonlyArray<string>): Result.Result<void, CliError> => {
	const allowed: ReadonlyArray<string> = configSettings
	const unknown = Arr.findFirst(keys, (k) => !allowed.includes(k))
	return Option.isNone(unknown)
		? Result.void
		: new SettingRefused({ fault: { kind: "unknown", setting: unknown.value } }).pipe(
				cliError,
				Result.fail
			)
}

/** Refuses the value of `setting`, which is not of its kind. */
export const malformedSetting = (
	setting: "installations" | "schema" | "logins" | "migrations" | "rolePrefixBytes" | "planAdvice"
): Result.Result<never, CliError> =>
	new SettingRefused({ fault: { kind: "malformed", setting } }).pipe(cliError, Result.fail)

const nonempty = (v: unknown): v is string => typeof v === "string" && v.length > 0

/**
 * The settings the export's read leaves unread, each read once off the typed configuration instead, so it keeps the
 * type defineConfig gave it: the installations' import, a function, and the connection, an Effect, which a copy of its
 * properties would not be.
 */
const typedSettings: ReadonlySet<string> = new Set(["connection"])

/**
 * Checks a configuration value, the default export of `file`, whose directories `path` resolves. The export is read
 * once at the boundary (core/host.ts readCaller): its own settings, the plain ones copied as data and the typed ones
 * (typedSettings) each read once off the configuration defineConfig typed, a throw or a getter refusing the export
 * (ExportRefused `unreadable`); every check reads that read, and the resolved configuration holds what it checked.
 */
const resolveConfigWith = (
	path: Path.Path,
	value: unknown,
	file: string
): Result.Result<ResolvedConfig, CliError> => {
	const directory = path.dirname(file)
	if (!Predicate.isObject(value)) {
		return new ExportRefused({ file, fault: "notAnObject" }).pipe(cliError, Result.fail)
	}
	const typed = definedConfig(value)
	if (Option.isNone(typed)) {
		return new ExportRefused({ file, fault: "notDefined" }).pipe(cliError, Result.fail)
	}
	const config = typed.value
	const unreadable = cliError(new ExportRefused({ file, fault: "unreadable" }))
	const read = readHost(unreadable, () => {
		const own = readCaller(value, typedSettings)
		if (!own.ok) {
			return Result.fail(unreadable)
		}
		const keys = own.value.keys
		return Result.succeed({
			keys,
			plain: own.value.data,
			connection: keys.includes("connection") ? config.connection : undefined
		})
	})
	if (Result.isFailure(read)) {
		return Result.fail(read.failure)
	}
	const settings = onlyKeys(read.success.keys)
	if (Result.isFailure(settings)) {
		return Result.fail(settings.failure)
	}
	const {
		installations: installationsSetting,
		migrations: migrationsSetting,
		rolePrefixBytes: rolePrefixSetting,
		planAdvice: planAdviceSetting
	} = read.success.plain
	const { connection } = read.success
	/** The same value as plain JavaScript passes it: a configuration written in JavaScript is checked all the same. */
	const passedConnection: unknown = connection
	if (!nonempty(migrationsSetting)) {
		return malformedSetting("migrations")
	}
	const rolePrefixBytes = parseRolePrefixBound(rolePrefixSetting)
	if (rolePrefixBytes === undefined) {
		return malformedSetting("rolePrefixBytes")
	}
	const planAdvice = parsePlanAdvice(planAdviceSetting)
	if (planAdvice === undefined) {
		return malformedSetting("planAdvice")
	}
	if (connection === undefined || !Effect.isEffect(passedConnection)) {
		return new SettingRefused({ fault: { kind: "unconnected" } }).pipe(cliError, Result.fail)
	}
	const migrations = path.resolve(directory, migrationsSetting)
	const installations = configuredKeys(path, migrations, installationsSetting)
	if (Result.isFailure(installations)) {
		return Result.fail(installations.failure)
	}
	return Result.succeed({
		file,
		directory,
		migrations,
		rolePrefixBytes,
		planAdvice,
		installations: installations.success,
		connection
	})
}

/**
 * The configuration's `installations` read (ConfiguredKey): a record of at least one entry, each under its installation
 * key, which parseInstallationKey admits, of a function importing its module; refused by name where it holds none
 * (`keyless`), at the first key the rule refuses (`key`), and as malformed where it is no record of functions.
 */
const configuredKeys = (
	path: Path.Path,
	migrations: string,
	setting: unknown
): Result.Result<Arr.NonEmptyReadonlyArray<ConfiguredKey>, CliError> => {
	if (!Predicate.isObject(setting) || Arr.isArray(setting) || typeof setting === "function") {
		return malformedSetting("installations")
	}
	const read: Array<ConfiguredKey> = []
	for (const [text, load] of Rec.toEntries(setting)) {
		const key = parseInstallationKey(text)
		if (!key.ok) {
			return new SettingRefused({ fault: { kind: "key", fault: key.error } }).pipe(
				cliError,
				Result.fail
			)
		}
		if (typeof load !== "function") {
			return malformedSetting("installations")
		}
		read.push({
			key: key.value,
			directory: path.join(migrations, key.value),
			load: () => Promise.resolve().then(() => load())
		})
	}
	return Arr.isArrayNonEmpty(read)
		? Result.succeed(read)
		: new SettingRefused({ fault: { kind: "keyless" } }).pipe(cliError, Result.fail)
}

/**
 * The configuration `config`, resolved from `loaded`, held to read nothing `grizzle generate` writes: no file of its
 * migrations directory among the file modules its import loaded (ConfigFile `closure`), or ConfigReadsGenerated naming
 * each. A configuration that read one would stop loading once generate wrote it in another format, or removed it, and
 * then the generate that writes it again could not run; held here, at every command's first stage, the configuration
 * that starts to read one is refused the first time it does, while the file still reads.
 */
export const readsNothingGenerated = (
	loaded: ConfigFile,
	config: ResolvedConfig,
	path: Path.Path
): Result.Result<ResolvedConfig, CliError> => {
	const read = Arr.filter(loaded.closure(), (module) => {
		const relative = path.relative(config.migrations, module)
		return relative !== "" && !Str.startsWith("..")(relative) && !path.isAbsolute(relative)
	})
	return Arr.isReadonlyArrayNonEmpty(read)
		? new ConfigReadsGenerated({ file: loaded.file, migrations: config.migrations, read }).pipe(
				cliError,
				Result.fail
			)
		: Result.succeed(config)
}

/**
 * Checks a configuration value, the default export of `file`.
 */
export const resolveConfig = Effect.fn("resolveConfig")(function* (
	value: unknown,
	file: string
): Effect.fn.Return<ResolvedConfig, CliError, Path.Path> {
	const path = yield* Path.Path
	return yield* Effect.fromResult(resolveConfigWith(path, value, file))
})
