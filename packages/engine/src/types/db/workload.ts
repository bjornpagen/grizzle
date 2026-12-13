import type { HostKeysOf } from "#compiler/core/brand.ts"
import type { ClockUnit } from "#compiler/core/clock.ts"
import type { Phantom } from "#compiler/core/phantom.ts"
import type {
	AnyChangeSet,
	ChangeSetAt,
	PlannedStrata,
	RepeatedArraysOf
} from "#compiler/types/changeset/changeset.ts"
import type { MembersTyped, Refusal } from "#compiler/types/core/phantom.ts"
import type {
	ContextsOf,
	OrderedAt,
	OrderedBase,
	PageOf,
	ParamsOf,
	QueryAt,
	QueryBase
} from "#compiler/types/query/query.ts"
import type { AnyClosed, AnyRelation } from "#compiler/types/schema/relation.ts"
import type { AnySchema, LevelsOf, RelationOf } from "#compiler/types/schema/schema.ts"
import type { Side } from "#compiler/types/schema/statements.ts"
import type { AnyRole, WithinRoleContexts, WriteListOf } from "#compiler/types/schema/world.ts"

/** A stored or closed relation of L, which a key reads through. */
type KeyedAt<L> = L extends unknown ? Extract<RelationOf<L>, AnyRelation | AnyClosed> : never

/**
 * A key of a relation over L: the relation itself, for its primary key, or a candidate key of an ordinary relation of
 * L, a Key from key() over a side of its whole relation's fields (KeyOn).
 */
type KeyAt<L> = KeyedAt<L> | KeyOn<Extract<KeyedAt<L>, AnyRelation>>

/**
 * A candidate key of one of the relations R, told by its kind and its side, whose source is one of them, as key()
 * builds one (schema/statements.ts CandidateKey), and never by the records it delivers. CandidateKey of a union of
 * relations is one key over all of them, whose records the checker infers from the side's source as the union of every
 * relation's, reduced by subtype at each member's check against the workload's programs: past a thousand relations of
 * distinct headings, as a role of metis's reads, more than the checker represents (TS2590). Told by its side, a key is
 * held to its own relation, one member of R.
 */
interface KeyOn<R> {
	readonly kind: "key"
	readonly side: Side<R, ReadonlyArray<string>>
}

/**
 * What a ChangeSet X of a workload over S writes: over a role, only relations its write list names, as the role's compile
 * refuses any other by name; over a schema, any of its relations. A read writes nothing, and a ChangeSet whose type
 * states no writes, a JavaScript caller's, is the compile's alone to judge.
 */
type WritesWithin<S, X> = S extends AnyRole
	? X extends AnyChangeSet
		? X extends Phantom<{ readonly writes: WriteListOf<S> }>
			? unknown
			: Refusal<"a ChangeSet writes only relations its role's write list names">
		: unknown
	: unknown

/**
 * A workload member that pages its ordered query O: paged(O), whose handle reads a window of it, its input's `window`
 * anchored at the start, the end, or after or before a row's key. A plain ordered member reads the whole query, and
 * generate compiles a page template only for a paged one.
 */
export interface Paged<O> {
	readonly paged: O
}

/**
 * A workload member that answers its read X, a query, an ordered query, a paged one or a relation's key, at its call's
 * instant alone and never live: answered(X). Its handle holds `once` and its explains, and no `watch`, and over HTTP its
 * answer is its reset, its upserts, its ready, then its end: no change wakes it, so its login needs no live source for
 * it. A clocked read is answered already, with its clock (Clocked).
 */
export interface Answered<X> {
	readonly answered: X
}

/**
 * A workload member that applies its ChangeSet C as a load: loaded(C), many documents' facts, each a call's facts of C,
 * in one set-based apply under one lock per unit C writes, every law C's writes keep checked once over the apply
 * (load/types.ts). It is planned with its login's workload, but a login's Db has no handle of it: only the installation's
 * owner runs a load (@bjornpagen/grizzle/deploy apply), in a window that holds the store alone.
 */
export interface Loaded<C> {
	readonly loaded: C
}

/** The read a member runs, past its answered(...) (Answered), or the program itself where it is no answered member. */
export type ReadOf<X> = X extends Answered<infer Y> ? Y : X

/**
 * A workload member that serves the program X, a query, an ordered query or a ChangeSet, with each parameter its binding
 * B names bound to the database's clock in that parameter's unit: clocked(X, B). The reading is the instant the call's
 * transaction began, transaction_timestamp(), one value in every statement of the call and at or before every snapshot
 * it takes, counted since the Unix epoch, floored: in microseconds, PostgreSQL's own resolution, or milliseconds. No call
 * supplies it, so the member's input holds every other parameter of X alone. A clocked read is an answered one with its
 * clock (Answered), answered at that instant and never live, since time passing is no change: its handle answers
 * `once` and no `watch`.
 */
export interface Clocked<X, B> {
	readonly clocked: X
	readonly clock: B
}

/** The language a parameter N of X delivers, its scalar entry's (types/core ParamType). */
type LanguageOf<X, N> = N extends keyof ParamsOf<X>
	? ParamsOf<X>[N] extends { readonly language: infer L }
		? L
		: never
	: never

/**
 * The parameters of X a clock reading may bind: each scalar parameter whose values are bigints, by the language its
 * entry states (types/core ParamType): bigint, natural, or a consumer's domain over either, at any depth of its chain.
 */
type ClockableOf<X> = {
	readonly [N in keyof ParamsOf<X>]: ParamsOf<X>[N] extends { readonly language: bigint }
		? N
		: never
}[keyof ParamsOf<X>]

/**
 * What a clock binding binds one parameter to (clocked): its unit, for an int8 or natural parameter; for a consumer's
 * domain over either, its unit beside the keys of the domain's chain, `{ unit, keys }`, as the reading is cast to the
 * domain at bind, a value of it the clock makes, which the host makes only through each of their mints (mintOf).
 */
export type ClockEntry =
	| ClockUnit
	| { readonly unit: ClockUnit; readonly keys: readonly [symbol, ...Array<symbol>] }

/**
 * Whether a binding's entry E fits the parameter of language L it binds: a unit alone where L is no consumer's domain;
 * a unit beside exactly the keys L is marked by (core/brand.ts HostKeysOf), each of them and no other, where it is.
 */
type EntryFits<L, E> = [HostKeysOf<L>] extends [never]
	? E extends ClockUnit
		? true
		: false
	: E extends { readonly keys: infer Ks extends ReadonlyArray<symbol> }
		? [Exclude<HostKeysOf<L>, Ks[number]>] extends [never]
			? [Exclude<Ks[number], HostKeysOf<L>>] extends [never]
				? true
				: false
			: false
		: false

/**
 * What clocked(X, B) binds: at least one parameter, each a bigint parameter of X (ClockableOf), each to the entry its
 * type takes (EntryFits); any other binding is refused by the Refusal the types name.
 */
type ClockBindingOf<X, B> = [keyof B] extends [never]
	? Refusal<"clocked binds at least one parameter of the program to the database's clock">
	: [Exclude<keyof B, ClockableOf<X>>] extends [never]
		? [MisfitOf<X, B>] extends [never]
			? unknown
			: Refusal<"clocked binds only parameters of the program whose values are bigints: int8 or natural to its unit, one consumer's domain over either to { unit, keys }, every key of its chain">
		: Refusal<"clocked binds only parameters of the program whose values are bigints: int8 or natural to its unit, one consumer's domain over either to { unit, keys }, every key of its chain">

/** The parameters B binds to an entry their type does not take (EntryFits). */
type MisfitOf<X, B> = {
	readonly [N in keyof B]: EntryFits<LanguageOf<X, N>, B[N]> extends true ? never : N
}[keyof B]

/**
 * clocked(program, binding): the workload member that binds `program`'s parameters to the database's clock (Clocked),
 * each to its entry (ClockEntry), a consumer's domain's with the keys of its chain.
 */
export type ClockedConstructor = <
	const X extends QueryBase | OrderedBase | AnyChangeSet,
	const B extends { readonly [N in string]: ClockEntry }
>(
	program: X,
	binding: B & ClockBindingOf<X, B>
) => Clocked<X, B>

/** A read of a workload over L: a query, an ordered query, an ordered query that pages, or a relation's key. */
type ReadAt<L> = QueryAt<L> | OrderedAt<L> | Paged<OrderedAt<L>> | KeyAt<L>

/**
 * A program of a workload over S, over S or a level below it, L: a read, live or answered (Answered), a ChangeSet, or
 * one of a query, an ordered query or a ChangeSet with parameters bound to the database's clock (Clocked). A read
 * states no isolation: each runs as one statement READ COMMITTED READ ONLY. What a ChangeSet writes is each
 * member's check (WritesWithin), so its refusal names the rule.
 */
type ProgramAt<L> =
	| ReadAt<L>
	| Answered<ReadAt<L>>
	| ChangeSetAt<L>
	| Loaded<ChangeSetAt<L>>
	| Clocked<QueryAt<L> | OrderedAt<L> | ChangeSetAt<L>, unknown>

/**
 * The contexts a program of a workload matches: a query's or ordered query's, a paged one's, a clocked one's program's,
 * an answered one's read's, or a ChangeSet's, its members' and read-backs'; a key matches none.
 */
type ProgramContexts<X> =
	X extends Answered<infer Y>
		? ProgramContexts<Y>
		: X extends Loaded<infer C>
			? ProgramContexts<C>
			: X extends Paged<infer O>
				? ContextsOf<O>
				: X extends Clocked<infer P, unknown>
					? ProgramContexts<P>
					: X extends AnyChangeSet
						? X extends Phantom<{ readonly contexts: infer Cx }>
							? Cx
							: never
						: ContextsOf<X>

/**
 * A ChangeSet program's array members, which a served call's facts key by op and relation (FactsCheck): none two of one
 * op and one relation in two strata (RepeatedArraysOf, read from the members' positions, never their rows), as generate
 * refuses them (UnservedMember `repeated`). The repeated arrays are a parameter of their own (ArraysRepeated): a tuple
 * of RepeatedArraysOf here would be a reference the checker defers, holding the ChangeSet in its mapper, and deciding it
 * would instantiate the ChangeSet whole, its schema with it.
 */
type ArraysOnce<X> = X extends AnyChangeSet ? ArraysRepeated<RepeatedArraysOf<X>> : unknown
type ArraysRepeated<Repeated> = [Repeated] extends [never]
	? unknown
	: Refusal<"a served ChangeSet's facts hold one array for each op and relation: merge the strata's array members of this op and relation into one">

/** The program a member serves: a clocked member's program, or the member itself. */
type ClockedProgram<X> = X extends Clocked<infer P, unknown> ? P : X

/**
 * What a workload checks of its program X (WorkloadConstructor): a ChangeSet's appends beside its immutable owner's
 * insert (PlannedStrata), its array members of one op and relation in one stratum (ArraysOnce), its writes within its
 * role's write list (WritesWithin), and every program's contexts within its role's (WithinRoleContexts). A program
 * whose keys name no ChangeSet's reads and no clock, every program of a union of them included (Kinds), writes nothing
 * and holds no strata, so of the four checks only its contexts' can refuse it: that is all it is checked by, its
 * contexts read by key (ReadContexts). A read is told by its keys, never by a test of it: a query holds its schema,
 * and a conditional the checker resolves instantiates its operands whole, every relation of the schema with them.
 */
type ProgramChecks<S, X> = ChecksOf<S, X, Kinds<X>>
/**
 * ProgramChecks over the kinds K of X's programs, a parameter of its own: a tuple of an alias over X is a reference the
 * checker resolves later, holding X, and deciding the test instantiates it, X whole with it.
 */
type ChecksOf<S, X, K> = [K] extends ["read"]
	? ["read"] extends [K]
		? WithinRoleContexts<S, ReadContexts<X>>
		: AllChecks<S, X>
	: AllChecks<S, X>
type AllChecks<S, X> = PlannedStrata<ClockedProgram<X>> &
	ArraysOnce<ClockedProgram<X>> &
	WritesWithin<S, ClockedProgram<X>> &
	WithinRoleContexts<S, ProgramContexts<X>>

/**
 * Each program of X by its keys: "write" for a ChangeSet's (its reads) or a clocked member's (its clock), and for a
 * value typed `any`, whose keys are every name; "read" for any other.
 */
type Kinds<X> = X extends unknown
	? "reads" extends keyof X
		? "write"
		: "clocked" extends keyof X
			? "write"
			: "read"
	: never

/**
 * ProgramContexts of the programs ChecksOf hands it, each member of a union its own: reads with no clock and no
 * ChangeSet's reads (Kinds), told by their keys: an answered member's read's (a read of ProgramAt's, with neither key
 * either), a paged member's ordered query's, and a query's own, read off its phantom by key (ContextsOf). An answered
 * read typed `any` is read by ProgramContexts itself.
 */
type ReadContexts<X> = X extends unknown
	? symbol extends keyof X
		? ProgramContexts<X>
		: "answered" extends keyof X
			? ReadContexts<X["answered" & keyof X]>
			: "paged" extends keyof X
				? ContextsOf<X["paged" & keyof X]>
				: ContextsOf<X>
	: never

/**
 * workload(schema, programs): each program over a level of the schema (ProgramAt), a ChangeSet's appends each beside
 * its immutable owner's insert (PlannedStrata) and its array members of one op and relation in one stratum
 * (ArraysOnce), and, over a role, a ChangeSet writing only what the role's write list names (WritesWithin) and every
 * program matching only the contexts the role's relations read (WithinRoleContexts), as the role's compile refuses any
 * other. A workload over a schema runs on each role of its login, so the compile alone judges its contexts. A program
 * typed `any` is refused (MembersTyped).
 */
export type WorkloadConstructor = <
	S extends AnySchema | AnyRole,
	const Programs extends Record<string, ProgramAt<LevelsOf<S>>>
>(
	schema: S,
	programs: Programs & {
		readonly [K in keyof Programs]: ProgramChecks<S, Programs[K]>
	} & MembersTyped<Programs>
) => Workload<S, Programs>

/**
 * A workload: the named programs an application runs over S, which a login owns (login(..., { connections, workload })), whose
 * access paths justify indexes and which DbLayer.make compiles once, at startup. Types only:
 * packages/engine/src/program/workload implements workload.
 */
export interface Workload<S, Programs> {
	readonly schema: S
	readonly programs: Programs
}

/** Any workload: the members every one has. */
export type AnyWorkload = Workload<AnySchema | AnyRole, Readonly<Record<string, unknown>>>

/**
 * What paged takes: an ordered query, one orderBy(...) made, that is no page over a bounded heterogeneous union
 * (types/query/query.ts PageOf), which the page compiler refuses; any other value is refused with the Refusal a page's
 * read of it gives, so the diagnostic names it.
 */
type PagedArgument<O> = O extends OrderedBase ? PageOf<O> : Refusal<"page needs an ordered query">

/** paged(ordered): the workload member that pages the ordered query `ordered` (Paged). */
export type PagedConstructor = <const O>(ordered: O & PagedArgument<O>) => Paged<O>

/**
 * What answered takes, by what it is: a read, a query, an ordered query, a paged one, or a relation's key (a stored or
 * closed relation, or a Key over one), as answeredMember admits (program/workload/value.ts isAnswerableRead); any other
 * value, a ChangeSet, a clocked one and an answered member among them, is refused with the Refusal that names what it
 * takes. Which schema the read is over is the workload's to judge (ProgramAt).
 */
type AnsweredArgument<X> = X extends
	| QueryBase
	| OrderedBase
	| Paged<OrderedBase>
	| AnyRelation
	| AnyClosed
	| KeyOn<AnyRelation>
	? unknown
	: Refusal<"answered takes a read: a query, an ordered query, a paged one or a relation's key">

/** answered(read): the workload member that answers the read `read` once, never live (Answered). */
export type AnsweredConstructor = <const X>(read: X & AnsweredArgument<X>) => Answered<X>

/** What loaded takes: a ChangeSet; any other value is refused with the Refusal that names what it takes. */
type LoadedArgument<C> = C extends AnyChangeSet ? unknown : Refusal<"loaded takes a ChangeSet">

/** loaded(changeSet): the workload member that applies the ChangeSet `changeSet` as a load (Loaded). */
export type LoadedConstructor = <const C>(changeSet: C & LoadedArgument<C>) => Loaded<C>
