/**
 * The names the load-session program reads (test/types/api/load-session.ts), its prelude (test/support/prelude.ts):
 * the program imports these alone, each through this module.
 */
export { apply, type LoadDocuments, type LoadSession } from "#adapter/load/run.ts"
export type { ServedLoad } from "#compiler/plan/load.ts"
