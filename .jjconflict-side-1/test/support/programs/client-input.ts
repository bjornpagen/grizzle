/**
 * The names the client-input program reads (test/types/api/client-input.ts), its prelude (test/support/prelude.ts):
 * the program imports these alone, each through this module, grizzle's through the package's root and its client
 * entry, as a consumer imports them.
 */
export {
	bit,
	ChangeSet,
	closed,
	domain,
	int4,
	int8,
	mintOf,
	param,
	query,
	range,
	relation,
	schema,
	str,
	v,
	variant
} from "#index.ts"
export type { ProgramClient } from "#client/client.ts"
