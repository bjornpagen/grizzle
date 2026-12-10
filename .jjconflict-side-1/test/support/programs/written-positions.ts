/**
 * The names the written-positions program reads (test/types/schema/written-positions.ts), its prelude
 * (test/support/prelude.ts): the program imports these alone, each through this module.
 */
export {
	accumulated,
	drawn,
	generated,
	instant,
	int8,
	natural,
	place,
	variant
} from "#compiler/public/fields.ts"
export { closed, relation } from "#compiler/public/schema.ts"
