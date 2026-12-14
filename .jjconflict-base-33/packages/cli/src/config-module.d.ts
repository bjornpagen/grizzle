/**
 * The project's configuration file as the command line (main.ts) imports it: by the fixed specifier `grizzle:config`,
 * which its resolve hook maps to the file the command names. Its default export is read at run time (config.ts
 * readConfig), so it is typed as unknown here.
 */
declare module "grizzle:config" {
	const config: unknown
	export default config
}
