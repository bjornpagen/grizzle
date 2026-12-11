/**
 * The names the total-fold delivery program reads (test/types/evidence/total-folds.ts), its prelude
 * (test/support/prelude.ts): the program imports these alone, each through this module.
 */
export { query, v } from "#compiler/public/query.ts"
export type { InputOrigin, TermOf } from "#compiler/public/query.ts"
export { Deliver } from "#test/support/agreement/schema.ts"
