/**
 * The names the pattern-param program reads (test/types/compute/pattern-param.ts), its prelude
 * (test/support/prelude.ts): the program imports these alone, each through this module.
 */
export { Logic, Text } from "#compiler/public/compute.ts"
export { type ParamArg, type ParamsOf, query, v } from "#compiler/public/query.ts"
export { relation, schema } from "#compiler/public/schema.ts"
export { str } from "#compiler/public/text.ts"
export { Id } from "#test/support/ids.ts"
