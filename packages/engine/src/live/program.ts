/**
 * What a served program takes and answers, at the type level, by its program type X: its input, its value and its
 * events, each chosen by the program's shape.
 */
import type * as Stream from "effect/Stream"
import type { WrittenCounts } from "#compiler/core/counts.ts"
import type { Delivering, phantom } from "#compiler/core/phantom.ts"
import type { EventOfShape, ShapeFailure, ValueEventOfShape } from "#compiler/live/events.ts"
import type { ReadState, WriteState } from "#compiler/live/fold.ts"
import type { RowKey } from "#compiler/live/key.ts"
import type { KeyedList } from "#compiler/live/keyed.ts"
import type { WireInput } from "#compiler/live/shape.ts"
import type {
	AnyChangeSet,
	ArraysOf,
	FactsCheck,
	FactsRow,
	StoredWritesOf
} from "#compiler/types/changeset/changeset.ts"
import type {
	BaseOf,
	BundleParams,
	HostScalar,
	NoParamsArg,
	OnlyParams,
	ParamArg,
	ParamsContribution,
	ParamValue,
	Refusal,
	UnionToIntersection
} from "#compiler/types/core/phantom.ts"
import type { Answered, Clocked, Paged, ReadOf } from "#compiler/types/db/workload.ts"
import type { ParamsOf } from "#compiler/types/query/query.ts"
import type { AnyClosed, AnyRelation } from "#compiler/types/schema/relation.ts"
import type { CandidateKey, KeyValues } from "#compiler/types/schema/statements.ts"

/**
 * A read's input: exactly the parameters its program takes, `{}` where none; a paged read's adds its window
 * (WindowInput). A read takes no facts: only a ChangeSet's input holds them (Input).
 */
export interface ReadInput<P> {
	readonly params: P
}

/**
 * A ChangeSet's input: exactly the parameters and facts its program takes, both always present, `{}` where none, its
 * facts under every op and relation of its array members (FactsBy).
 */
export interface Input<P, F> {
	readonly params: P
	readonly facts: F
}

/**
 * Where a window of an ordered program starts: its first rows; the rows after a key; its last rows; the rows before a
 * key; or the rows at a position. A key is the program's completed order, so an anchor is a row's key as its events
 * carry it. A position is the count of rows of that order before the window, 0 for its first row, a safe integer of at
 * least 0: page n of size m, counting pages from 1, is the window of size m at position (n - 1) * m. A position names
 * a row only within one snapshot, since a write before it moves every row after it, and its statement reads and
 * discards the rows before it; a key names a row in every snapshot, and its statement seeks it.
 */
export type Anchor =
	| { readonly kind: "start" }
	| { readonly kind: "after"; readonly key: RowKey }
	| { readonly kind: "end" }
	| { readonly kind: "before"; readonly key: RowKey }
	| { readonly kind: "at"; readonly position: number }

/**
 * A paged program's window, beside its params: `size` rows from `anchor`. An empty window is the end of the rows;
 * scrolling is a new call, and a window is live as any value is.
 */
export interface Window {
	readonly anchor: Anchor
	readonly size: number
}

/**
 * A ChangeSet's outcome, sent after its COMMIT, over its read-backs Reads and the stored relations W it writes:
 * `accepted`, some relation's count is nonzero, with every written relation's counts and the read-backs; or
 * `unchanged`, with the read-backs. Every refusal is an error (CallError), never an outcome.
 */
export type WriteOutcome<Reads, W extends string> =
	| {
			readonly _tag: "accepted"
			readonly counts: WrittenCounts<W>
			readonly reads: Reads
	  }
	| { readonly _tag: "unchanged"; readonly reads: Reads }

/** What a key member reads by: a relation's primary key, a closed relation's, or a candidate key. */
type KeyTarget = AnyRelation | AnyClosed | CandidateKey<AnyRelation>

/**
 * The shape of a served program's answer: a read's is a list, in its order, a write's a write, and an answered read's,
 * a clocked one's among them, its list answered at its call's instant alone (AnsweredShapeOf).
 */
export type ShapeOf<X> =
	X extends Answered<infer R> ? AnsweredShapeOf<ShapeOfProgram<R>> : ShapeOfProgram<X>

/** The answered shape of a read of shape S: a list's answeredList. */
type AnsweredShapeOf<S> = S extends "list" ? "answeredList" : never

/**
 * The shape of a program's answer (ShapeOf), an answered member's read unwrapped: a clocked read's is an
 * answered one's (ShapeOf of its program answered), since time passing is no change.
 */
type ShapeOfProgram<X> =
	X extends Clocked<infer P, unknown>
		? P extends AnyChangeSet
			? "write"
			: ShapeOf<Answered<P>>
		: X extends AnyChangeSet
			? "write"
			: "list"

/**
 * The program a served member runs: an answered member's read's, a paged member's ordered query, a clocked member's
 * program, or the member itself.
 */
type ProgramOf<X> =
	X extends Answered<infer R>
		? ProgramOf<R>
		: X extends Paged<infer O>
			? O
			: X extends Clocked<infer P, unknown>
				? P
				: X

/** The records a program delivers, as its own type states them: a read's rows, a ChangeSet's read-backs. */
type RecordsOf<X> = ProgramOf<X> extends Delivering<infer A> ? A : never

/** A served read's rows, each a record of its head fields: its program's. */
export type RowOf<X> = Extract<RecordsOf<X>, object>

/** A served write's outcome: a ChangeSet's over its read-backs, each program of a union its own. */
export type OutcomeOf<X> = X extends unknown
	? WriteOutcome<RecordsOf<X>, StoredWritesOf<ProgramOf<X>>>
	: never

/** A paged program's input: its ordered query's params and the window it reads. */
export interface WindowInput<P> extends ReadInput<P> {
	readonly window: Window
}

/**
 * The array members whose facts a served program X's calls take, by op, then relation name (ArraysOf): its program's
 * (ProgramOf), a clocked ChangeSet's its ChangeSet's; unknown, none, for a program that holds none.
 */
type ArraysTakenBy<X> = ArraysOf<ProgramOf<X>>

/**
 * The parameter map a served program X's calls bind, its read's for an answered member (ParamsOf): a paged member's
 * ordered query's; a clocked member's program's but for the params its clock binds, which no call supplies.
 */
type ParamsTakenBy<X> = ParamsOfProgram<ReadOf<X>>

/** The parameter map a program's calls bind (ParamsTakenBy), its read unwrapped: unknown for a program typed `any`, which
 * may bind any. */
type ParamsOfProgram<X> = 0 extends 1 & X
	? unknown
	: X extends Paged<infer O>
		? ParamsOf<O>
		: X extends Clocked<infer P, infer B>
			? Omit<ParamsOf<P>, keyof B>
			: ParamsOf<X>

/**
 * The facts of the slots A (ArraysOf), a total record over the ChangeSet's array members: under each op of its slots a
 * record of an array of rows under each relation of that op's slots, an empty array where the call states no facts of
 * that member; for A of none, the record of no op, `{}`.
 */
type FactsBy<A> = object & {
	readonly [Op in keyof A]: { readonly [N in keyof A[Op]]: ReadonlyArray<FactsRow<A[Op][N]>> }
}

/**
 * A served program's input: a key member's key values; a paged member's params and window; a ChangeSet's, a clocked
 * one's among them, params and facts (ParamsTakenBy, ArraysTakenBy); any other read's params; an answered member's its
 * read's.
 */
export type InputOf<X> = InputOfProgram<ReadOf<X>>

/** A program's input (InputOf), its read unwrapped. */
type InputOfProgram<X> =
	X extends Paged<unknown>
		? WindowInput<ParamArg<ParamsOfProgram<X>>>
		: X extends KeyTarget
			? ReadInput<KeyValues<X> & { readonly [K in keyof KeyValues<X>]: ParamValue }>
			: ShapeOfProgram<X> extends "write"
				? Input<ParamArg<ParamsOfProgram<X>>, FactsBy<ArraysTakenBy<X>>>
				: ReadInput<ParamArg<ParamsOfProgram<X>>>

/** The parameters an input holds. */
type ParamsIn<I> = I extends { readonly params: infer P } ? P : unknown

/** The facts an input holds. */
type FactsIn<I> = I extends { readonly facts: infer F } ? F : unknown

/**
 * The served program readers by key, what a workload handle reads its program X by (adapter types/db.ts
 * MemberHandle): each of ShapeOf, RowOf, OutcomeOf, InputOf, ValueOf and EventOf, the program's kind told by
 * its keys and its parts read by key (ReadByKey, ProgramByKey, the phantom's members), never by a test of it. A query
 * holds its schema, and a conditional the checker resolves instantiates its operands whole, every relation of the
 * schema with them, once for every query a Db serves. A program's keys tell its kind: an answered member's `answered`, a
 * paged one's `paged`, a clocked one's `clocked`, a ChangeSet's `reads`, and a relation's, a closed relation's or a
 * candidate key's `kind`; a query and an ordered query have none of them. A
 * value typed `any` or `never`, or one with a symbol index signature, whose keys are every symbol, is read by the
 * structural readers above (ByKeys). One with a string index signature, a wide record's, whose keys are every string
 * and so name no kind, is read as a write of rows no heading types, binding parameters no map types. The structural readers stay what a type generic in its program reads (client
 * Watched, ProgramClient): the checker measures a generic type's variance in its program through them, and a test of a
 * program's keys relates no two programs, which would make such a type invariant in it.
 */
type ByKeys<X> = symbol extends keyof X ? false : true

/**
 * The read a member runs, past its answered(...), or the program itself where it is no answered member (workload.ts
 * ReadOf), by its keys.
 */
type ReadByKey<X> = X extends unknown
	? ByKeys<X> extends true
		? "answered" extends keyof X
			? X["answered" & keyof X]
			: X
		: ReadOf<X>
	: never

/** ShapeOf by the program's keys: an answered member's its read's, answered (AnsweredShapeOf). */
export type ServedShape<X> = X extends unknown
	? ByKeys<X> extends true
		? "answered" extends keyof X
			? AnsweredShapeOf<ShapeOfRead<X["answered" & keyof X]>>
			: ShapeOfRead<X>
		: ShapeOf<X>
	: never

/**
 * The shape of a program's answer (ShapeOf), its member's read, by its keys. A paged member's `paged` is read first,
 * though the arms after it read a paged member as a list too: without it the checker's instantiation of a handle
 * generic in its program (adapter types/db.ts MemberCalls) is excessively deep (TS2589).
 */
type ShapeOfRead<X> = X extends unknown
	? ByKeys<X> extends true
		? "paged" extends keyof X
			? "list"
			: string extends keyof X
				? "write"
				: "clocked" extends keyof X
					? ClockedShapeOf<X["clocked" & keyof X]>
					: "reads" extends keyof X
						? "write"
						: "list"
		: ShapeOfProgram<X>
	: never

/** A clocked member's shape by its program's keys: a ChangeSet's a write, a read's its answered one's (ServedShape). */
type ClockedShapeOf<P> = P extends unknown
	? ByKeys<P> extends true
		? "reads" extends keyof P
			? "write"
			: ServedShape<Answered<P>>
		: ShapeOfProgram<Clocked<P, unknown>>
	: never

/** ProgramOf by the member's keys. */
type ProgramByKey<X> = X extends unknown
	? ByKeys<X> extends true
		? "answered" extends keyof X
			? ProgramByKey<X["answered" & keyof X]>
			: "paged" extends keyof X
				? X["paged" & keyof X]
				: "clocked" extends keyof X
					? X["clocked" & keyof X]
					: X
		: ProgramOf<X>
	: never

/** RecordsOf by the program's keys. */
type RecordsByKey<X> = ByKeys<X> extends true ? DeliveredBy<ProgramByKey<X>> : RecordsOf<X>

/**
 * What a program delivers (Delivering), read by key as the inference reads it: the records it states, and unknown where
 * it states none. A by-key program's records are read off its one phantom member, never by matching the program whole
 * against Delivering, whose cost at each served call grows with the schema: quadratic in a program that adds relations
 * and rules together, a second difference of 3,200 instantiations at 20, 40 and 60 (query/budget/scaling.test.ts).
 */
type DeliveredBy<P> =
	ByKeys<P> extends true
		? DeliversKey extends keyof P
			? P[DeliversKey & keyof P]
			: unknown
		: [P] extends [Delivering<infer A>]
			? A
			: never
type DeliversKey = keyof Delivering<unknown>

/** RowOf by the program's keys. */
export type ServedRow<X> = Extract<RecordsByKey<X>, object>

/** OutcomeOf by the program's keys, a write's alone: a read has no outcome. */
export type ServedOutcome<X> =
	"write" extends ServedShape<X>
		? ByKeys<X> extends true
			? string extends keyof X
				? WriteOutcome<unknown, string>
				: WriteOutcome<RecordsByKey<X>, StoredWritesOf<ProgramByKey<X>>>
			: OutcomeOf<X>
		: never

/** ArraysTakenBy by the program's keys: a query's and an ordered query's none, as ArraysOf reads them. */
export type ServedArrays<X> =
	ByKeys<X> extends true ? ArraysByKey<ProgramByKey<X>> : ArraysTakenBy<X>
type ArraysByKey<P> = P extends unknown
	? ByKeys<P> extends true
		? "reads" extends keyof P
			? ArraysOf<P>
			: "kind" extends keyof P
				? ArraysOf<P>
				: unknown
		: ArraysOf<P>
	: never

/** ParamsTakenBy by the program's keys. */
export type ServedParams<X> = ByKeys<X> extends true ? ParamsOfRead<ReadByKey<X>> : ParamsTakenBy<X>

/** The parameter map a program's calls bind (ParamsOfProgram), its read unwrapped, by its keys. */
type ParamsOfRead<X> = X extends unknown
	? ByKeys<X> extends true
		? "paged" extends keyof X
			? ProgramParams<X["paged" & keyof X]>
			: string extends keyof X
				? unknown
				: "clocked" extends keyof X
					? Omit<ProgramParams<X["clocked" & keyof X]>, keyof X["clock" & keyof X]>
					: ProgramParams<X>
		: ParamsOfProgram<X>
	: never

/**
 * A program's parameter map (query.ts ParamsOf, core/phantom.ts ParamsOfTerm), read off its phantom by key
 * (core/phantom.ts BundleParams), each program of a union its own; a value indexed by number, an array, read by ParamsOf itself. The phantom is read
 * through NonNullable, an intersection, never Exclude, a conditional whose operand would be the phantom, which holds the
 * query's schema; a phantom stated as unknown reads as {} there, which states no parameters either.
 */
type ProgramParams<P> = P extends unknown
	? ByKeys<P> extends true
		? number extends keyof P
			? ParamsOf<P>
			: UnionToIntersection<ParamsContribution<PhantomParams<P>>>
		: ParamsOf<P>
	: never
type PhantomParams<P> = typeof phantom extends keyof P
	? BundleParams<P[typeof phantom & keyof P]>
	: unknown

/** InputOf by the program's keys. */
export type ServedInput<X> =
	ByKeys<X> extends true ? InputOfRead<ReadByKey<X>> : InputOfProgram<ReadOf<X>>

/**
 * A program's input (InputOfProgram), its read unwrapped, by its keys, each input built over its parts (InputFrom,
 * WindowFrom): an interface written over an alias of X is a reference the checker resolves later, holding X.
 */
type InputOfRead<X> = X extends unknown
	? ByKeys<X> extends true
		? "paged" extends keyof X
			? WindowFrom<ParamArg<ParamsOfRead<X>>>
			: "kind" extends keyof X
				? ReadFrom<KeyValues<X> & { readonly [K in keyof KeyValues<X>]: ParamValue }>
				: "write" extends ShapeOfRead<X>
					? InputFrom<ParamArg<ParamsOfRead<X>>, FactsBy<ArraysByKey<ProgramByKey<X>>>>
					: ReadFrom<ParamArg<ParamsOfRead<X>>>
		: InputOfProgram<X>
	: never
type InputFrom<P, F> = Input<P, F>
type ReadFrom<P> = ReadInput<P>
type WindowFrom<P> = WindowInput<P>

/** Whether a served program X reads by a key (KeyTarget), by its keys. */
export type KeyRead<X> =
	ByKeys<X> extends true
		? false extends KeyReads<X>
			? false
			: true
		: ReadOf<X> extends KeyTarget
			? true
			: false
type KeyReads<X> = X extends unknown ? ("kind" extends keyof ReadByKey<X> ? true : false) : never

/**
 * What a caller's input I of a served program must be, by what its call reads of the program: its input In, its array
 * members A, its parameters Ps and whether it reads by a key, a Db handle's the ServedInput, ServedArrays, ServedParams
 * and KeyRead of its program X (adapter types/db.ts MemberCalls), a typed client's those of the input it sends
 * (ClientInput, ClientArrays). I is inferred from the input alone, apart from the program, so a literal's parameters
 * take part in no inference that would widen them ("Front" to string), and checked here after, once the program's parts
 * are read (a type over I and X that waits for I holds X, and is instantiated again, X whole, once I is known), each
 * member at its own key, so a refusal lands where the input holds it, a variable of a wider type refused where the
 * runtime refuses it, as a literal is:
 * - its members In's exactly, the runtime reading a record of exactly those (adapter db/input.ts);
 * - its params In's, naming no other parameter (OnlyParams, adapter reader/params.ts readParams), but a key member's,
 *   read by the key's fields alone, so a whole fact of its relation names its key;
 * - a ChangeSet's facts those of A's slots (FactsCheck, runtime/write/members.ts memberFactsOf, and the record of no
 *   op for a program that holds none, adapter db/input.ts noFacts): under every op of its slots and no other, an array
 *   under every relation of that op's slots and no other, an empty one where the call states none, each checked as
 *   insert, delete and put check their own, so no fact holds a field beyond its row and no two literal facts share a
 *   key with different values; a read holds no facts;
 * - a paged member's window a Window.
 */
export type InputCheckOf<I, In, A, Ps, Key extends boolean> = OnlyInputMembersOf<I, In> & {
	readonly [K in keyof In]: K extends "facts"
		? FactsCheck<FactsIn<I>, A>
		: K extends "params"
			? In[K] & (Key extends true ? unknown : OnlyParams<ParamsIn<I>, Ps>)
			: In[K]
}

/**
 * What a typed client (@bjornpagen/grizzle/client) sends for a value T of a served program's input, read off T, the
 * host type its field gives it: a leaf (Leaf) at its base (BaseOf), so a domain's value is its base's, which the
 * server's door and PostgreSQL judge, and a set over a roster the plain set of the roster's handles, which the client
 * encodes by the codes the login's document carries, since the browser holds no domain's mint and no roster; and a
 * record or an array, at its base, member by member, a row's fields, a variant's arm's and a range's endpoints among
 * them.
 */
export type ClientInput<T> = T extends Leaf ? BaseOf<T> : ClientMembers<BaseOf<T>>

/** A record's or an array's members each its ClientInput, mapped over B itself, so an array stays one, a tuple too. */
type ClientMembers<B> = { readonly [K in keyof B]: ClientInput<B[K]> }

/**
 * A value a client sends whole (ClientInput): a scalar's host value that is no record (HostScalar), every domain over
 * one and every intersection over a primitive with it, a row's key and a relation parameter's Stream.
 */
type Leaf = HostScalar | RowKey | Stream.Stream<unknown, unknown>

/**
 * The array members A (ArraysOf) as a typed client states their facts: each slot's row its ClientInput, its relation
 * its own, so FactsCheck judges a client's facts as a Db handle's, against the rows the client sends.
 */
export type ClientArrays<A> = {
	readonly [Op in keyof A]: {
		readonly [N in keyof A[Op]]: Omit<A[Op][N], "row"> & {
			readonly row: ClientInput<FactsRow<A[Op][N]>>
		}
	}
}

/**
 * Whether a program of input In takes no input: no parameter (NoParamsArg, whose keys are every text), no facts (a
 * read's input holds none, a ChangeSet's names no op) and no window. Its typed calls take no argument (CallArgs), as
 * the runtime reads its wire (calledInput).
 */
export type NoInput<In> = "window" extends keyof In
	? false
	: In extends { readonly params: infer P }
		? string extends keyof P
			? In extends { readonly facts: infer F }
				? [keyof F] extends [never]
					? true
					: false
				: true
			: false
		: false

/**
 * The arguments of a typed call of a program of input In (a Db handle's and a typed client's): none where it takes no
 * input (NoInput), so `{ params: {} }` is no argument of such a call; else its one input I, inferred apart from the
 * program and checked after as `Check`.
 */
export type CallArgs<I, In, Check> = NoInput<In> extends true ? [] : [input: I & NoInfer<Check>]

/** The input of a read that takes none (NoInput), which its typed calls are called without. */
const noReadInput: ReadInput<NoParamsArg> = Object.freeze({ params: Object.freeze({}) })

/** The input of a ChangeSet that takes none (NoInput), which its typed calls are called without. */
const noChangeInput: Input<NoParamsArg, FactsBy<unknown>> = Object.freeze({
	params: Object.freeze({}),
	facts: Object.freeze({})
})

/** A call of no argument stands for `none`, the input of a program that takes none; any other, for the list of them. */
const noArgument = (given: ReadonlyArray<unknown>, none: unknown): unknown =>
	given.length === 0 ? none : given

/** A call of one argument stands for it; any other, for the list of them. */
const oneArgument = (given: ReadonlyArray<unknown>): unknown =>
	given.length === 1 ? given[0] : given

/**
 * The input a typed call, its arguments `given`, stands for, by its program's input shape `input` (CallArgs): a
 * program that takes no input, a read of no parameters or a ChangeSet of no parameters and no facts, is called with no
 * argument and stands for the input of none, `{ params: {} }` or `{ params: {}, facts: {} }`; any other, a page's
 * always, is called with its one input. The arguments of any other count are the list of them, which every reader of an
 * input refuses as no record of its members, so one reader judges every call's input. The wire and the untyped doors
 * that take a call's body read the input itself.
 */
export const calledInput = <L>(input: WireInput<L>, given: ReadonlyArray<unknown>): unknown => {
	switch (input.kind) {
		case "read":
			return input.params.length === 0 ? noArgument(given, noReadInput) : oneArgument(given)
		case "call":
			return input.params.length === 0 && input.facts.length === 0
				? noArgument(given, noChangeInput)
				: oneArgument(given)
		case "key":
		case "window":
			return oneArgument(given)
	}
}

/** An input I holds the members of its program's input In alone (OnlyInputMembers). */
type OnlyInputMembersOf<I, In> = [Exclude<keyof I, keyof In>] extends [never]
	? unknown
	: Refusal<"an input holds its params, a ChangeSet's facts and a paged member's window, alone">

/** ValueOf by the program's keys: each shape's value, read only for the shape X's answer has (ServedShape). */
export type ServedValue<X> = ServedValueOf<X, ServedShape<X>>

/**
 * A read's value over its rows: its KeyedList, named through an alias over the row alone. A member's call maps its
 * program through the call's own mapper (adapter types/db.ts CallsOf), and the class referenced over a row the program
 * defers holds the program, so each call instantiated it whole, its schema with it, two instantiations a relation at
 * every read (test/types/query/budget/scaling.test.ts); through the alias a call instantiates the row alone.
 */
type ListOf<Row extends object> = KeyedList<Row>

/**
 * A key member's value: the row stored at the key it was called at, `held`, or that key, `unheld`, where no row is
 * stored at it. A key member binds a key of its relation whole, so its read holds at most one row, a fact its value
 * states, never a list of at most one.
 */
export type KeyedRow<Row, Key> =
	| { readonly kind: "held"; readonly row: Row }
	| { readonly kind: "unheld"; readonly key: Key }

/** The key a key member X is called at, by its keys (ReadByKey): its relation's key's values. */
type ServedKey<X> = KeyValues<ReadByKey<X>>

/** The value of a program X whose answer has shape S, each shape's member read only where S is it. */
type ServedValueOf<X, S> = S extends "list" | "answeredList"
	? KeyRead<X> extends true
		? KeyedRow<ServedRow<X>, ServedKey<X>>
		: ListOf<ServedRow<X>>
	: S extends "write"
		? ServedOutcome<X>
		: never

/**
 * A served program's value: a read's keyed list, at its call's instant or live alike, a key member's KeyedRow, and a
 * write's outcome.
 */
export type ValueOf<X> = {
	readonly list: ReadValueOf<X>
	readonly answeredList: ReadValueOf<X>
	readonly write: OutcomeOf<X>
}[ShapeOf<X>]

/** A read's value (ValueOf): a key member's KeyedRow at its key's values, any other read's keyed list. */
type ReadValueOf<X> =
	ReadOf<X> extends KeyTarget ? KeyedRow<RowOf<X>, KeyValues<ReadOf<X>>> : ListOf<RowOf<X>>

/** A served program's events, by its shape (live/events.ts events). */
export type EventOf<X> = EventOfShape<ShapeOf<X>, RowOf<X>, OutcomeOf<X>>

/**
 * The events of a served program X's answer its value is made of (live/events.ts ValueEventOfShape): every event but
 * its error and its end, which end the answer and carry no part of its value.
 */
export type ValueEventOf<X> = ValueEventOfShape<ShapeOf<X>, RowOf<X>, OutcomeOf<X>>

/** A served program's state as its events build it (live/fold.ts fold, foldWrite), by its shape. */
export type StateOf<X> = {
	readonly list: ReadState<RowOf<X>, ShapeFailure<"list">>
	readonly answeredList: ReadState<RowOf<X>, ShapeFailure<"answeredList">>
	readonly write: WriteState<OutcomeOf<X>>
}[ShapeOf<X>]
