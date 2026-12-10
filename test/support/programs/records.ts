/**
 * The names the records agreement's generated program reads (test/types/schema/records.ts), its prelude
 * (test/support/prelude.ts): the program imports these alone, each through this module.
 */
export { Logic, Text } from "#compiler/public/compute.ts"
export { ChangeSet } from "#compiler/public/changeset.ts"

export { param, query, v } from "#compiler/public/query.ts"
export type { HeadOf, ImmediateHeadOf } from "#compiler/public/query.ts"
export { recordsFacts } from "#compiler/public/schema.ts"
export {
	login,
	records,
	recordsQuery,
	role,
	schema,
	wholeEntriesOf,
	writesUnder
} from "#compiler/public/schema.ts"
export { workload } from "#compiler/public/workload.ts"
export { int4 } from "#compiler/public/fields.ts"
export type { Fact } from "#compiler/public/schema.ts"
export {
	Blurb,
	Book,
	Chapter,
	Digital,
	Ink,
	Paper,
	Remark,
	Shelf,
	Shelves,
	Spine
} from "#test/support/fixtures/records/shelves.ts"
export { Id, toId } from "#test/support/ids.ts"
