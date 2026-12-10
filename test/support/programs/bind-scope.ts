/**
 * The names the bind-scope program reads (test/types/changeset/bind-scope.ts), its prelude (test/support/prelude.ts):
 * the program imports these alone, each through this module.
 */
export { ChangeSet } from "#compiler/public/changeset.ts"
export { int8 } from "#compiler/public/fields.ts"
export { Logic } from "#compiler/public/compute.ts"
export { param, query, v } from "#compiler/public/query.ts"
export { relation, schema } from "#compiler/public/schema.ts"
