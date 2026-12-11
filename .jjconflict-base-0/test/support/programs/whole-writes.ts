/**
 * The names the whole-writes program reads (test/types/schema/whole-writes.ts), its prelude (test/support/prelude.ts):
 * the program imports these alone, each through this module.
 */
export { relation as dynamicRelation } from "#compiler/public/dynamic.ts"
export { int4 } from "#compiler/public/fields.ts"
export { mutable, relation, schema, unit, type WholeWritesOf } from "#compiler/public/schema.ts"
