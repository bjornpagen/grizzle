/**
 * The names the domain-host programs read (test/types/api/domain-host.ts), their prelude (test/support/prelude.ts):
 * the programs import these alone, each through this module, grizzle's through the package's root, as a consumer
 * imports them.
 */
export {
	accumulated,
	bool,
	ChangeSet,
	clocked,
	closed,
	closedId,
	date,
	domain,
	drawn,
	float4,
	float8,
	fn,
	int2,
	int4,
	int8,
	Logic,
	mintOf,
	money,
	natural,
	numeric,
	param,
	query,
	range,
	relation,
	row,
	rows,
	schema,
	str,
	Type,
	uuid,
	v,
	variant,
	vector
} from "#index.ts"
export type { Fact, HeadOf, Infer, Marked, ParamArg, ParamsOf } from "#index.ts"
