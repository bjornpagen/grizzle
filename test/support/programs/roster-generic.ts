/**
 * The names the roster-generic program reads (test/types/query/roster-generic.ts), its prelude (test/support/prelude.ts):
 * the program imports these alone, each through this module.
 */
export { Logic, Text } from "#compiler/public/compute.ts"
export { closedId, int4 } from "#compiler/public/fields.ts"
export { param, query, v } from "#compiler/public/query.ts"
export type { HeadOf } from "#compiler/public/query.ts"
export { closed, relation, schema } from "#compiler/public/schema.ts"
export { str } from "#compiler/public/text.ts"
