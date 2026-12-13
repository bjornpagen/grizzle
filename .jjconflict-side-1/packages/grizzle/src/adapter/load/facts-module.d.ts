/**
 * A load's caller's facts module as an ingest child (packages/grizzle/src/adapter/load/ingest-worker.ts) imports it: by
 * the fixed specifier `grizzle:facts`, which the child's module resolve hook maps to the module its start names. Its
 * `facts` export is checked at run time, so it is typed as unknown here.
 */
declare module "grizzle:facts" {
	export const facts: unknown
}
