import { Option } from "effect"
import type { GrizzleConfig, NonEmptyInstallations } from "#adapter/types/config.ts"

/**
 * The configurations defineConfig typed, by identity. The command line reads only these: a configuration is always
 * `export default defineConfig({ ... })`, so its connection and its password, whose requirements and error channels
 * exist only in their types, are always ones defineConfig's signature typed: the connection an Effect requiring at
 * most FileSystem and Path, and the password a function of a role returning an Effect of a Redacted, failing with
 * CredentialFailure, with no requirement.
 */
const defined = new WeakMap<object, GrizzleConfig>()

/**
 * Each key of `C` that no configuration has, a setting the command line's loader refuses (cli/config.ts onlyKeys,
 * cli/errors.ts configSettings), as a setting of no value: a configuration that names one is refused at it, where a type
 * parameter alone, which takes every subtype, admitted it (qti-pie's configurations of a deleted setting
 * typechecked, and generate refused them at its configuration stage).
 */
type NoOtherSettings<C> = { readonly [K in Exclude<keyof C, keyof GrizzleConfig>]: never }

/**
 * defineConfig, the identity function that types a configuration file (its shape:
 * packages/grizzle/src/adapter/types/config.ts), grizzle.config.ts by convention, and takes exactly its settings
 * (NoOtherSettings), at least one installation among them (NonEmptyInstallations), as the command line's loader does.
 *
 * This module is public: the configuration barrel (packages/grizzle/src/adapter/public/config.ts) re-exports it. It
 * imports no Node module, so the package root stays free of them. The command line (config.ts) reads the
 * configurations defineConfig typed from this module's one registry: the bin and the application import this one file,
 * through the package's export and through config.ts, so they share its module instance and its WeakMap.
 */
export const defineConfig = <const C extends GrizzleConfig>(
	config: C &
		NoOtherSettings<C> & { readonly installations: NonEmptyInstallations<C["installations"]> }
): C => {
	defined.set(config, config)
	return config
}

/** The configuration defineConfig typed as `value`, when it did. Not re-exported by the public barrel. */
export const definedConfig = (value: object): Option.Option<GrizzleConfig> =>
	Option.fromUndefinedOr(defined.get(value))
