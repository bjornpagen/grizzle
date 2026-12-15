/**
 * A data step's module as `grizzle migrate new --step` (step.ts) imports it: by the fixed specifier `grizzle:step`,
 * which its resolve hook maps to the module the flag names. Its default export is read at run time (step.ts stepOf),
 * so it is typed as unknown here.
 */
declare module "grizzle:step" {
	const step: unknown
	export default step
}
