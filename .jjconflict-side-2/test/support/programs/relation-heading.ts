/**
 * The names the relation-heading program reads (test/types/query/relation-heading.ts), its prelude
 * (test/support/prelude.ts): the program imports these alone, each through this module.
 */
export { int4 } from "#compiler/public/fields.ts"
export { relation } from "#compiler/public/schema.ts"
export type { RuleValue } from "#compiler/query/build/rule.ts"
export type { FieldBase } from "#compiler/types/fields/field.ts"
export { Id } from "#test/support/ids.ts"
