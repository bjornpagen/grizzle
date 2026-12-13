/**
 * The project's schema modules as the command line (describe.ts) imports them: by the fixed specifier
 * `grizzle:schemas`, whose module its load hook writes, one namespace export per configured module. Each namespace is
 * read at run time, so the module is typed as unknown here.
 */
declare module "grizzle:schemas" {
	const schemas: unknown
	export default schemas
}
