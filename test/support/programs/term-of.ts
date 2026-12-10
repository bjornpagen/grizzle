/**
 * The names the term-of program reads (test/types/query/term-of.ts), its prelude (test/support/prelude.ts): the program
 * imports these alone, each through this module.
 */
export { Num } from "#compiler/public/compute.ts"
export { int8 } from "#compiler/public/fields.ts"
export { param, query, v } from "#compiler/public/query.ts"
export type { TermOf } from "#compiler/public/query.ts"
export { relation, schema } from "#compiler/public/schema.ts"
