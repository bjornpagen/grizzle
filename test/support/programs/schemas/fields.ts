/**
 * The names of public/fields.ts the schema agreement's generated program reads as Fi
 * (test/support/agreement/schemas.ts), its prelude (test/support/prelude.ts): the program reads that namespace through
 * this module alone.
 */
export { Logic, Text } from "#compiler/public/compute.ts"
export {
	accumulated,
	bigserial,
	bit,
	Bit,
	bool,
	cidr,
	closedId,
	domain,
	date,
	drawn,
	float4,
	float8,
	generated,
	inet,
	int2,
	int4,
	int8,
	mintOf,
	money,
	Money,
	natural,
	numeric,
	Numeric,
	serial,
	slot,
	smallserial,
	range,
	Uuid,
	uuid,
	uuidv7,
	variant,
	Vector,
	vector
} from "#compiler/public/fields.ts"
export type { Range } from "#compiler/public/compute.ts"
export type {
	AccumulatedField,
	BitField,
	CalendarDate,
	ClosedIdField,
	Domain,
	DateField,
	DrawnField,
	Field,
	FieldBase,
	FixedRangeField,
	Infer,
	LiteralOf,
	Marked,
	MoneyField,
	NaturalField,
	NumericField,
	NumericTypmodField,
	RangeEndpointLike,
	RangeField,
	VectorField
} from "#compiler/public/fields.ts"
export { Id, idKey } from "#test/support/ids.ts"
export type { IdKey } from "#test/support/ids.ts"
