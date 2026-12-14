/**
 * Public barrel: a configuration file's shape and defineConfig, which every configuration is built by: `export default
 * g.defineConfig({ installations, migrations, rolePrefixBytes, connection })`, every setting required, and the shape of
 * the installations module it imports. The command line reads the configurations defineConfig typed from the same
 * module.
 */
export { defineConfig } from "#adapter/config/define.ts"
export type {
	GrizzleConfig,
	InstallationModule,
	LoginSignIn,
	MigrationConnectionConfig,
	SignIn
} from "#adapter/types/config.ts"
