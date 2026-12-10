/**
 * The names the exact fields program reads (test/types/schema/exact-fields.ts), its prelude (test/support/prelude.ts):
 * the program imports these alone, each through this module.
 */
export { ChangeSet } from "#compiler/public/changeset.ts"
export { Logic, Num, Text, Type } from "#compiler/public/compute.ts"
export {
	domain,
	exactInteger,
	exactMoney,
	generated,
	int4,
	int8,
	Money,
	money,
	numeric,
	Numeric
} from "#compiler/public/fields.ts"
export type { Field } from "#compiler/public/fields.ts"
export { param, query, v } from "#compiler/public/query.ts"
export { relation, schema } from "#compiler/public/schema.ts"
