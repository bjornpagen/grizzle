/**
 * The client plan: every engine name @bjornpagen/grizzle/client loads, each re-exported from the one module that holds
 * it, and those of the reader of a login's OpenAPI document it loads (@bjornpagen/grizzle-openapi/document). Every
 * module it re-exports is browser-safe: it loads no Node module, no Effect, no compiler and no runtime of a served
 * layer, only the live event model, the wire codecs, the exact values they decode into and the constructors of every
 * value an input holds (Numeric, Money, Vector, Sha256, Uuid, Inet, Cidr). .fallowrc.json's
 * plan-client zone holds the facade to that.
 */
export { defect } from "@bjornpagen/grizzle-text/base/invariant"
export type { CompileError } from "#compiler/core/errors.ts"
export { formatKey } from "#compiler/core/format.ts"
export { formattedValue } from "#compiler/core/formatted.ts"
export { isList, isPlainRecord } from "#compiler/core/record.ts"
export { referenceKey } from "#compiler/core/share.ts"
export { trusted, trustedJson } from "#compiler/core/trusted.ts"
export { encodeInput, slotDecoders } from "#compiler/live/codec.ts"
export {
	type DocumentProgramWire,
	type DocumentRoleWire,
	type DocumentWire,
	routePath
} from "#compiler/live/document.ts"
export {
	type CallError,
	type CallErrorKind,
	type CredentialCause,
	type CredentialReason,
	callError,
	type EventDescriptor,
	events,
	type ListValueEvent,
	type Retry,
	type Shape,
	type ShapeFailure,
	type StaleCause,
	type UnavailableCause,
	type UnavailableReason,
	type ValueRole,
	type WriteValueEvent,
	wireHeader
} from "#compiler/live/events.ts"
export {
	fold,
	foldWrite,
	opening,
	type ReadState,
	type WriteState,
	writeOpening
} from "#compiler/live/fold.ts"
export { RowKey } from "#compiler/live/key.ts"
export { calledInput } from "#compiler/live/program.ts"
export {
	type Ends,
	type Entry,
	type EntryAt,
	KeyedList,
	type Unheld
} from "#compiler/live/keyed.ts"
export type {
	Anchor,
	CallArgs,
	ClientArrays,
	ClientInput,
	InputCheckOf,
	KeyRead,
	ServedArrays,
	ServedInput,
	ServedParams,
	ShapeOf,
	ValueEventOf,
	ValueOf,
	Window,
	WriteOutcome
} from "#compiler/live/program.ts"
export type { RelationCounts, WrittenCounts } from "#compiler/core/counts.ts"
export type { MemberWire, RoleWitness } from "#compiler/live/shape.ts"
export { trustedMember, type WireJson, type WireScalar } from "#compiler/live/wire.ts"
export { Numeric } from "#compiler/scalar/values/decimal.ts"
export { Money } from "#compiler/scalar/values/money.ts"
export { Cidr, Inet } from "#compiler/scalar/values/net.ts"
export { Sha256 } from "#compiler/scalar/values/sha256.ts"
export { Uuid } from "#compiler/scalar/values/uuid.ts"
export { Vector } from "#compiler/scalar/values/vector.ts"
