import type { DbOf } from "#adapter/types/db.ts"

/**
 * Public barrel: Db, its workload handles' types (WorkloadHandles, MemberHandle, MemberCalls, the explains and the
 * measure), the explain types (StatementPlan, Plan and their parts) and the measure's (CallMeasure and its parts). packages/grizzle/src/runtime.ts re-exports it.
 *
 * `Db` is both the value Db.open lives on and the type of an opened database. The types are the public shapes of
 * packages/grizzle/src/adapter/types/db.ts; the value is the adapter's (packages/grizzle/src/adapter/db/served.ts). No
 * driver type appears here. A call's input, value and events, and the CallError every failure is, are the live event
 * model's (engine live/index.ts), re-exported here: Input (a ChangeSet's), ReadInput (a read's), WindowInput (a paged read's) and InputOf, a paged member's Window and Anchor, a row's
 * RowKey, ValueOf (a read's KeyedList, its Entry at a key, EntryAt, and its Ends, a write's WriteOutcome), RowOf (a served read's row) and OutcomeOf (a served write's
 * outcome), EventOf and each shape's events, and CallError with the kinds each source of a failure and each shape's
 * answer meet (FailureOf, ShapeFailure), and each once's (OnceFailure).
 */
import { openMoved } from "#adapter/db/moved.ts"
import { openDb } from "#adapter/db/served.ts"
import type { DbConstructor } from "#adapter/types/db.ts"
import type { BrokenLaws } from "#compiler/plan/common.ts"

export type {
	AttestedOptions,
	NoOpenOptions,
	OpenOptions,
	TokenOptions
} from "#adapter/types/db.ts"

export const Db: DbConstructor = { open: openDb, openMoved }

/**
 * A call's deadline (adapter/deadline.ts): Sla.parse reads the caller's bound once at its boundary, Deadline.provide and
 * Deadline.provideStream discharge CallDeadline, which every once, write watch, explain and measure requires,
 * Deadline.within narrows it, and Deadline.perRead discharges ReadSla, which a read's watch requires.
 */
export {
	type CallDeadline,
	Deadline,
	type ReadSla,
	Sla,
	type SlaFault,
	SlaRefused
} from "#adapter/deadline.ts"

/**
 * grizzle's artifact format (engine core/format-version.ts artifactFormat), the identity of every file generate writes
 * and the codec texts a served file's programs read: a reader folding it into a fingerprint of what it read (den's
 * RequestedWith) changes that fingerprint with every repin that changes the format, with no file regenerated.
 */
export { artifactFormat } from "#compiler/plan/runtime.ts"
export {
	type CalendarDate,
	Cidr,
	Inet,
	mintOf,
	Money,
	Numeric,
	Sha256,
	Uuid,
	Vector
} from "#compiler/plan/runtime.ts"
export type { BrokenLaws }
export type Db<R, P> = DbOf<R, P>

export type {
	Anchor,
	CallError,
	CallErrorKind,
	CredentialCause,
	CredentialReason,
	Ends,
	Entry,
	EntryAt,
	EventOf,
	FailureOf,
	FailureSource,
	Input,
	InputOf,
	KeyedList,
	KeyedRow,
	ListEvent,
	OutcomeOf,
	ReadInput,
	RowKey,
	RowOf,
	Shape,
	ShapeFailure,
	StaleCause,
	UnavailableCause,
	UnavailableReason,
	Unheld,
	ValueOf,
	Window,
	WindowInput,
	WriteEvent,
	WriteOutcome
} from "#compiler/live/index.ts"

export type { CallFit } from "#adapter/apply/run.ts"
export { type FittedCall, UnitRefused, UnitsConflict } from "#adapter/apply/fitted.ts"
export type {
	CallMeasure,
	ChangeExplain,
	ChangeFit,
	FittedCallOf,
	PackedCall,
	PackOf,
	ExecutedPlan,
	ExecutedStatement,
	IndexMeasure,
	MeasuredBlocks,
	MeasureOf,
	MemberCalls,
	MemberHandle,
	OnceFailure,
	Plan,
	PlanFunction,
	PlanIndex,
	PlanTarget,
	ReadExplain,
	StatementPlan,
	StatementPlanning,
	TableMeasure,
	WorkloadHandles
} from "#adapter/types/db.ts"
