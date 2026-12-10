/**
 * The names the positions program reads (test/types/schema/positions.ts), its prelude (test/support/prelude.ts): the
 * program imports these alone, each through this module.
 */
export {
	accumulated,
	bit,
	domain,
	int4,
	int8,
	money,
	range,
	variant,
	vector
} from "#compiler/public/fields.ts"
export { closed } from "#compiler/public/schema.ts"
