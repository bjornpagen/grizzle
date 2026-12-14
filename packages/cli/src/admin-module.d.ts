/**
 * An installation's generated admin module as the command line (apply.ts) imports it: by the fixed specifier
 * `grizzle:admin`, which its resolve hook maps to the project's `admin/<root>.ts`. Its default export is read at run
 * time (apply.ts adminOf), so it is typed as unknown here.
 */
declare module "grizzle:admin" {
	const admin: unknown
	export default admin
}
