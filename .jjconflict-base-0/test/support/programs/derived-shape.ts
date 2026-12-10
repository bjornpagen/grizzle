/**
 * The names the derived shape program reads (test/types/schema/derived-shape.ts), its prelude (test/support/prelude.ts):
 * the program imports these alone, each through this module.
 */
export { int8 } from "#compiler/public/fields.ts"
export { param, query, v } from "#compiler/public/query.ts"
export { derived, relation, schema } from "#compiler/public/schema.ts"
