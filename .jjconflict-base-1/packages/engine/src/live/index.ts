/**
 * The live event model, runtime-free and browser-safe: what a served program's call takes and answers, its events and
 * errors as data, its keys, its values and the evaluators of them, which the server, the client and the tests share.
 */
export {
	type AnswerFailure,
	type CallError,
	type CallErrorIn,
	type CallErrorKind,
	type CallErrorOf,
	type CredentialCause,
	type CredentialReason,
	callError,
	callErrors,
	credentialCauses,
	type EventDescriptor,
	type EventOfShape,
	events,
	type FailureKind,
	type FailureOf,
	type FailureSource,
	type InputCause,
	type InputReason,
	inputCauses,
	type PatternInputRefusal,
	type AnsweredListEvent,
	type ListChange,
	type ListEvent,
	type ReadEvent,
	type ErrorPayload,
	type ErrorPayloadOf,
	type ErrorSlot,
	type ErrorSlotValues,
	type EventPayload,
	type EventPayloadOf,
	type EventSlot,
	type EventSlotValues,
	type Retry,
	type Role,
	type Shape,
	type ShapeFailure,
	type StaleCause,
	staleCauses,
	type UnavailableCause,
	type UnavailableReason,
	unavailableCauses,
	type WriteEvent
} from "#compiler/live/events.ts"
export {
	coalesceList,
	diffList,
	fold,
	foldWrite,
	opening,
	type ReadState,
	type WriteState,
	writeOpening
} from "#compiler/live/fold.ts"
export { formOf, type KeyFields, keyOf, RowKey, sameValue } from "#compiler/live/key.ts"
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
	EventOf,
	Input,
	InputCheckOf,
	InputOf,
	KeyRead,
	NoInput,
	OutcomeOf,
	RowOf,
	ServedArrays,
	ServedInput,
	ServedOutcome,
	ServedParams,
	ServedRow,
	ServedShape,
	ServedValue,
	ShapeOf,
	StateOf,
	ValueOf,
	Window,
	WindowInput,
	WriteOutcome
} from "#compiler/live/program.ts"
export type { RelationCounts, WrittenCounts } from "#compiler/core/counts.ts"
