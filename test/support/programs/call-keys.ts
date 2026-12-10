/**
 * The names the call-key program reads (test/types/evidence/call-keys.ts), its prelude (test/support/prelude.ts): the
 * program imports these alone, each through this module.
 */
export { Fn, Logic, Text } from "#compiler/public/compute.ts"
export { bool, int4, variant } from "#compiler/public/fields.ts"
export { type EvidenceOfQuery, param, query, v } from "#compiler/public/query.ts"
export { closed, fn, relation, row, rows, schema } from "#compiler/public/schema.ts"
export { str } from "#compiler/public/text.ts"
