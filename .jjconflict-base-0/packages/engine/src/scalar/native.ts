import { capabilitiesOf, type ScalarType } from "#compiler/ir/scalar.ts"

/**
 * The plain carriers an operation result can have without further metadata. numeric is none: a computed numeric
 * carries its bound (numericValue).
 */
export type PlainCarrier =
	| "int2"
	| "int4"
	| "int8"
	| "float4"
	| "float8"
	| "money"
	| "bool"
	| "date"
	| "inet"
	| "cidr"
	| "sha256"

/** Bytes of no refinement, frozen: bytea's own type, a plain bytea field's and Bytes.fromBase64's result. */
export const plainBytes: ScalarType = Object.freeze({
	carrier: "bytes",
	caps: capabilitiesOf("bytes"),
	domain: undefined
})

/** The plain result type of a carrier, frozen: no domain. */
export const plainType = (carrier: PlainCarrier): ScalarType =>
	Object.freeze({ carrier, caps: capabilitiesOf(carrier), domain: undefined })
