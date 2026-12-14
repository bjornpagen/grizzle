/**
 * The names the generic-role program reads (test/types/changeset/generic-role.ts), its prelude (test/support/prelude.ts):
 * the program imports these alone, each through this module.
 */
export { Logic, Text } from "#compiler/public/compute.ts"
export { ChangeSet } from "#compiler/public/changeset.ts"
export type { ChangeSetOf } from "#compiler/types/changeset/changeset.ts"
export { natural } from "#compiler/public/fields.ts"
export type { AnyRole, RoleOver } from "#compiler/public/schema.ts"
export { relation, role, schema, wholeEntriesOf } from "#compiler/public/schema.ts"
