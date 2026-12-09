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
import type { GrizzleConfig } from "#adapter/types/config.ts"
import {
	type CliError,
	ConfigReadsGenerated,
	configSettings,
	ExportRefused,
	cliError,
	SettingRefused
} from "#cli/errors.ts"
import { parseRolePrefixBound, type RolePrefixBound } from "#compiler/plan/migrate.ts"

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
 *         installations: () => import("./src/installations.ts"), migrations: "migrations", rolePrefixBytes: 0,
 *         connection
 *     })
 *
 * - `installations`: the import of the module that exports the configuration's `schemas` and `logins`
 *   (adapter/types/config.ts Installations), which only the commands that compile them call (installations.ts): the
 *   configuration module imports no schema, so the commands that apply what generate committed load none.
 * - `migrations`: the migrations directory, absolute or relative to the configuration file's directory.
 * - `rolePrefixBytes`: the bytes of the longest role prefix an installation of the configuration is under, 0 where
 *   none is (core/identity.ts RolePrefixBound). A login or role whose PostgreSQL role would pass PostgreSQL's 63 bytes
 *   under a prefix of that length (core/identity.ts longestRoleBytes) is refused by name, its role, its bytes and the
 *   limit, before any command writes anything; and the connection's `rolePrefix` is held to it (connection.ts).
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

export interface ResolvedConfig {
	/** The configuration file and its directory. */
	readonly file: string
	readonly directory: string
	/** The migrations directory, absolute. */
	readonly migrations: string
	/** The longest role prefix an installation is under (core/identity.ts RolePrefixBound). */
	readonly rolePrefixBytes: RolePrefixBound
	/**
	 * The configuration's installations as given, a function only the commands that compile them call
	 * (installations.ts), and check what its import yields.
	 */
	readonly installations: () => Promise<unknown>
	/**
	 * The configuration's connection as given, an Effect only `grizzle migrate`, `grizzle drift`, `grizzle roles` and
	 * `grizzle uninstall` run, and check what it yields (connection.ts).
	 */
	readonly connection: GrizzleConfig["connection"]
}

/** Refuses a setting of a configuration `value` that no configuration has. */
const onlyKeys = (value: Record<string, unknown>): Result.Result<void, CliError> => {
	const allowed: ReadonlyArray<string> = configSettings
	const unknown = Arr.findFirst(Rec.keys(value), (k) => !allowed.includes(k))
	return Option.isNone(unknown)
		? Result.void
		: Result.fail(
				cliError(new SettingRefused({ fault: { kind: "unknown", setting: unknown.value } }))
			)
}

/** Refuses the value of `setting`, which is not of its kind. */
export const malformedSetting = (
	setting: "installations" | "schemas" | "logins" | "migrations" | "rolePrefixBytes"
): Result.Result<never, CliError> =>
	Result.fail(cliError(new SettingRefused({ fault: { kind: "malformed", setting } })))

const nonempty = (v: unknown): v is string => typeof v === "string" && v.length > 0

/** Checks a configuration value, the default export of `file`, whose directories `path` resolves. */
const resolveConfigWith = (
	path: Path.Path,
	value: unknown,
	file: string
): Result.Result<ResolvedConfig, CliError> => {
	const directory = path.dirname(file)
	if (!Predicate.isObject(value)) {
		return Result.fail(cliError(new ExportRefused({ file, fault: "notAnObject" })))
	}
	const typed = definedConfig(value)
	if (Option.isNone(typed)) {
		return Result.fail(cliError(new ExportRefused({ file, fault: "notDefined" })))
	}
	const settings = onlyKeys(value)
	if (Result.isFailure(settings)) {
		return Result.fail(settings.failure)
	}
	const {
		installations: installationsSetting,
		migrations: migrationsSetting,
		rolePrefixBytes: rolePrefixSetting,
		connection: connectionSetting
	} = value
	if (!nonempty(migrationsSetting)) {
		return malformedSetting("migrations")
	}
	const rolePrefixBytes = parseRolePrefixBound(rolePrefixSetting)
	if (rolePrefixBytes === undefined) {
		return malformedSetting("rolePrefixBytes")
	}
	if (!Effect.isEffect(connectionSetting)) {
		return Result.fail(cliError(new SettingRefused({ fault: { kind: "unconnected" } })))
	}
	const migrations = path.resolve(directory, migrationsSetting)
	if (typeof installationsSetting !== "function") {
		return malformedSetting("installations")
	}
	return Result.succeed({
		file,
		directory,
		migrations,
		rolePrefixBytes,
		installations: typed.value.installations,
		connection: typed.value.connection
	})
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
		? Result.fail(
				cliError(
					new ConfigReadsGenerated({ file: loaded.file, migrations: config.migrations, read })
				)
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
