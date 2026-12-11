import type { Effect, Stream } from "effect"
import type { FittedCall, UnitRefused, UnitsConflict } from "#adapter/apply/fitted.ts"
import type { CallDeadline, ReadSla } from "#adapter/deadline.ts"
import type { OpenError } from "#adapter/errors/execution.ts"
import type { DbLayerService, ServedRole } from "#adapter/types/layer.ts"
import type {
	CallArgs,
	CallError,
	EventOfShape,
	InputCheckOf,
	KeyRead,
	ServedArrays,
	ServedInput,
	ServedOutcome,
	ServedParams,
	ServedRow,
	ServedShape,
	ServedValue,
	WriteOutcome,
	WrittenCounts
} from "#compiler/live/index.ts"
import type { BrokenLaws, Witness } from "#compiler/plan/change.ts"
import type { CallLocks } from "#compiler/plan/change.ts"
import type {
	AnyRole,
	AnySchema,
	AttestedFactsOf,
	Invariant,
	LawNameOf,
	Phantom,
	ReadsAttested,
	ReadsToken
} from "#compiler/plan/common.ts"

/**
 * Db.open's token: what the layer's verify turns into the payload the role's token contexts are decoded from, once per
 * Db, for a role that declares a context of a token's claims (ReadsToken). A role that declares none takes no token
 * (OpenOptions), and Db.open refuses one there (TokenUnmatched).
 */
export interface TokenOptions {
	readonly token: string
}

/**
 * Db.open's attested facts: under each context the role declares that its server attests (context.attested(...)), its one fact
 * (AttestedFactsOf), stated by the server where it opens the Db, never read from a token, for a role that declares
 * such a context (ReadsAttested) or whose type does not say; Db.open refuses a declared context left out, or a fact of
 * any other (AttestationRefused). A role that declares none takes no attested facts (OpenOptions).
 */
export interface AttestedOptions<R> {
	readonly attested: AttestedFactsOf<R>
}

/** Db.open's options for a role that declares no context: an object holding nothing. */
export type NoOpenOptions = Readonly<Record<string, never>>

/** Whether Db.open of role R takes attested facts: where it declares an attested context, or its type does not say. */
type TakesAttested<R> = ReadsAttested<R> extends false ? false : true

/**
 * Db.open's options for role R: its token (TokenOptions) exactly when the role declares a context of a token's claims,
 * its attested facts (AttestedOptions) exactly when it declares an attested one, and nothing beside them, so `{}`
 * opens a role that declares neither (NoOpenOptions). The snapshot is the layer's (DbConfig), since an application has
 * exactly one.
 */
export type OpenOptions<R> =
	ReadsToken<R> extends true
		? TakesAttested<R> extends true
			? TokenOptions & AttestedOptions<R>
			: TokenOptions
		: TakesAttested<R> extends true
			? AttestedOptions<R>
			: NoOpenOptions

/**
 * Db.open; packages/grizzle/src/adapter/db/served.ts implements it. It contacts nothing: every transaction of the Db it
 * yields takes the fence and the snapshot guard in its own round trip, and Db.open refuses only what the host alone can
 * judge. Usage: Db.open(Web.roles.member, { token }), where `Web` is the web login's served module's served login and the layer is
 * DbLayer.make({ login: Web, ... }): the role is reached through its served login, whose workloads give the Db its
 * programs (`db.workload`). The requirement DbLayer<R, "transaction"> is provided only by the layer of the login that
 * holds R, served from a file of the transaction's clock (ServedClock): a role of a moved file is Db.openMoved's, and
 * passing one here is a type error.
 */
export interface DbConstructor {
	open<R extends AnyRole, P>(
		role: ServedRole<R, P, "transaction">,
		options: OpenOptions<R>
	): Effect.Effect<DbOf<R, P>, OpenError, DbLayerService<R, "transaction">>
	/**
	 * Db.openMoved(role, options, instant): a test's Db of `role` over a moved clock (adapter/db/moved.ts), opened as
	 * Db.open opens it, its role a role of a served file compiled for a moved clock (compileServedMoved, ServedClock
	 * `moved`; a production file's role is Db.open's, and passing one here is a type error): each call of a clocked read or
	 * a change reads `instant` once, a bigint count of microseconds since the Unix epoch, and every reading of the
	 * database's clock in it, each clocked parameter's and each stamp's, is exactly that instant.
	 */
	openMoved<R extends AnyRole, P>(
		role: ServedRole<R, P, "moved">,
		options: OpenOptions<R>,
		instant: Effect.Effect<bigint>
	): Effect.Effect<DbOf<R, P>, OpenError, DbLayerService<R, "moved">>
}

/**
 * The opened database: its workload handles. packages/grizzle/src/adapter implements Db (db/served.ts, db/handles.ts);
 * the declarations here are its types.
 *
 * A Db is opened for a role R through its login, whose workloads' programs over R or a level of it are P: `workload`
 * holds their handles, one per program, each loaded once by the layer from the login's served file (DbLayer.make).
 * Every program runs as `grizzle generate` compiled it; a Db compiles none at the call.
 */
export interface DbOf<R, P> {
	readonly workload: WorkloadHandles<R, P>
}

/**
 * A Db's workload handles: each program of P under its name, for R (MemberHandle), so a handle of one Db's program is
 * no handle of another schema's.
 */
export type WorkloadHandles<R, P> = {
	readonly [K in keyof P]: MemberHandle<P[K], LawNamesOfRole<R>> &
		Phantom<{ readonly schema: Invariant<R> }>
}

/**
 * The names the levels of role R's base declare for their laws (LawNameOf), which a refusal of a call of the Db's names
 * its own laws by: read by key, any text where R states no base schema.
 */
export type LawNamesOfRole<R> = "base" extends keyof R
	? R["base" & keyof R] extends infer B extends AnySchema
		? LawNameOf<B>
		: string
	: string

/**
 * The calls of a served member of program X, whatever login serves X and whatever role it runs on: exactly `once` and
 * `watch`, each taking the program's input (live/program.ts InputOf: `{ params, facts }`, a paged member's
 * `{ params, facts, window }`), or no argument where it takes none (live/program.ts CallArgs), and a read's or a
 * change's explains, taking the same; an answered read's (workload Answered), a clocked
 * one's among them, `once` alone, since its answer is its read at its call's instant, which no change wakes. X itself is in the type, so a handle of
 * one program is no handle of another, whatever calls the two share, and a function over one served program takes any
 * login's handle of it.
 *
 * - `watch(input)`: the call's events (live/events.ts), typed by the program's shape (EventOf). A read's are `reset`,
 *   an `upsert` per row as it decodes, provisional, then `ready` after its COMMIT, then, live, an `upsert` or `remove`
 *   per change; a write's are its `outcome` after its COMMIT. Every failure is one `error` with its CallError, then
 *   `end`; the Stream itself never fails, and a read's runs until the consumer interrupts it.
 * - `once(input)`: watch taken to `ready`, folded (live/fold.ts): a read's value (ValueOf: its KeyedList, in its
 *   order), or a write's outcome; the CallError that ended it is its error.
 *
 * Every call is bound (adapter/deadline.ts): a once, a write's watch, an explain and a measure require CallDeadline,
 * the one deadline of the call they run in, which Deadline.provide(sla) discharges at the caller's boundary; a read's
 * watch requires ReadSla, each read it runs bound by its own deadline, which Deadline.perRead(sla) discharges. A call
 * whose deadline passes ends with `unavailable` (`timedOut`) where nothing committed, `commitUnknown` where a write's
 * COMMIT was sent and its answer did not come.
 */
export type MemberHandle<X, N extends string = string> = MemberCalls<X, N> &
	Phantom<{ readonly program: Invariant<X> }>

/**
 * A served member's calls (MemberHandle): its once, and its watch but for an answered read's, a clocked one's among
 * them, whose shape is an answered one (live/events.ts answeredList), and its explains, a read's or a change's by its
 * shape. Each takes an input I inferred apart from X and checked after as X's input exactly (live/program.ts
 * InputCheckOf), or no argument where it takes none (CallArgs): its params, its facts and a paged member's window,
 * each refused where the runtime refuses it.
 */
export type MemberCalls<X, N extends string = string> = CallsOf<
	ServedShape<X>,
	ServedInput<X>,
	ServedArrays<X>,
	ServedParams<X>,
	KeyRead<X>,
	ServedValue<X>,
	EventOfShape<ServedShape<X>, ServedRow<X>, ServedOutcome<X>, N>,
	N
>

/**
 * MemberCalls over the parts of X its calls read, each read once X is known (live/program.ts ServedShape, ServedInput,
 * ServedArrays, ServedParams, KeyRead, ServedValue, and its events): its shape Sh, its input In, its array members A,
 * its parameters Ps, whether it reads by a key, its value V and its events Ev. A call of a member of an interface over X
 * maps X to the program through the call's own mapper, which instantiates the program whole, its schema with it, so
 * the calls are over X's parts alone; and the shape is a parameter of its own, since a tuple of an alias over X,
 * `[ShapeOf<X>] extends [...]`, is a reference the checker resolves later, holding X. The shape tells every call
 * apart, once: an answered read's once and a read's explains; a write's once, watch and a change's explains; a read's
 * once, watch and explains.
 */
type CallsOf<Sh, In, A, Ps, Key extends boolean, V, Ev, N extends string> = [Sh] extends [
	"answeredList"
]
	? OnceCall<In, A, Ps, Key, V, N> & ReadExplain<In, A, Ps, Key>
	: [Sh] extends ["write"]
		? OnceCall<In, A, Ps, Key, V, N> &
				WatchCall<In, A, Ps, Key, Ev, CallDeadline> &
				ChangeExplain<In, A, Ps, Key> &
				ChangeFit<In, A, Ps, Key, V, N>
		: OnceCall<In, A, Ps, Key, V, N> &
				WatchCall<In, A, Ps, Key, Ev, ReadSla> &
				ReadExplain<In, A, Ps, Key>

/**
 * A served member's once: its events taken to ready, folded, the value V or the CallError that ended them, a refusal's
 * own laws named by one of N, bound by the deadline of the call it runs in (CallDeadline).
 */
interface OnceCall<In, A, Ps, Key extends boolean, V, N extends string> {
	once<const I>(
		...input: CallArgs<I, In, InputCheckOf<I, In, A, Ps, Key>>
	): Effect.Effect<V, CallError<N>, CallDeadline>
}

/**
 * A served member's watch: its events Ev, a read's live after its ready, each read it runs bound by its own deadline
 * (ReadSla), a write's bound by the deadline of the call it runs in (CallDeadline): the requirement Rq.
 */
interface WatchCall<In, A, Ps, Key extends boolean, Ev, Rq> {
	watch<const I>(
		...input: CallArgs<I, In, InputCheckOf<I, In, A, Ps, Key>>
	): Stream.Stream<Ev, never, Rq>
}

/**
 * A served read member's plan for a call's input, as its once takes it: the one statement its once sends, a paged
 * member's for its window's template and anchor, its generic plan, the one every session serves it by, under the
 * call's advice, in one transaction of the Db's role that is rolled back, the read's own, at its level
 * (served/forms.ts ServedRead isolation). `explain` asks for PostgreSQL's estimates alone and runs nothing;
 * `explainAnalyze` runs that plan with the call's values under EXPLAIN ANALYZE and reports what each node did beside
 * its estimates. Each fails as the member's once fails, with the CallError its read would end in.
 */
export interface ReadExplain<In, A, Ps, Key extends boolean> extends MeasureOf<In, A, Ps, Key> {
	explain<const I>(
		...input: CallArgs<I, In, InputCheckOf<I, In, A, Ps, Key>>
	): Effect.Effect<StatementPlan, CallError, CallDeadline>
	explainAnalyze<const I>(
		...input: CallArgs<I, In, InputCheckOf<I, In, A, Ps, Key>>
	): Effect.Effect<ExecutedStatement, CallError, CallDeadline>
}

/**
 * A served member's measure of a call's input, as its once takes it: the call's statements sent as its once sends them,
 * each its named prepared statement, so PostgreSQL runs the plan the session serves, under the call's advice, then
 * every trigger its transaction deferred to COMMIT fired, the rule judge's, its captures' and the deferred foreign keys'
 * among them, in one transaction of the Db's role that is rolled back, so it commits nothing. It answers what that
 * transaction did to each relation it touched, as PostgreSQL's cumulative statistics count it (CallMeasure): the whole
 * call's work, COMMIT's included, which no EXPLAIN of its own statements holds. It is no call: its answer holds no
 * outcome, no row and no read-back, so nothing of it can stand for the call's result. Against a deployed database it
 * is a measurement that changes nothing a later transaction reads, but it runs the call's writes for real until its
 * rollback: it takes their row locks and its borrows' locks and holds them until then, so a concurrent call of the
 * same rows waits on it as it would on the call itself. It fails with the CallError a read of its statements would end
 * in, a refusal of its laws at COMMIT's place among them.
 */
export interface MeasureOf<In, A, Ps, Key extends boolean> {
	measure<const I>(
		...input: CallArgs<I, In, InputCheckOf<I, In, A, Ps, Key>>
	): Effect.Effect<CallMeasure, CallError, CallDeadline>
}

/**
 * A served change member's plans for a call's input, as its once takes it: the estimates of every statement its once
 * sends, each its generic plan under the call's advice, in one transaction of the Db's role at READ COMMITTED that is
 * rolled back, so it writes nothing. A ChangeSet's
 * statements are never run under EXPLAIN ANALYZE, which would run them. It fails with the CallError a read of its statements would end in.
 */
export interface ChangeExplain<In, A, Ps, Key extends boolean> extends MeasureOf<In, A, Ps, Key> {
	explain<const I>(
		...input: CallArgs<I, In, InputCheckOf<I, In, A, Ps, Key>>
	): Effect.Effect<ReadonlyArray<StatementPlan>, CallError, CallDeadline>
}

/**
 * A served change member's call split at its lease, and a loader's units packed into calls, every call bound once:
 *
 * - `fit(input)`: the call fitted before any session is leased: its input admitted, its facts normalized and bound, its
 *   flight encoded, and that flight checked against every bound of its wire, each column's array (elements, bytes and
 *   the bytes PostgreSQL holds it in), each statement's Bind and the whole flight, as its leased session checks them.
 *   It fails with the CallError its once would, a refusal of its laws the host decides among them, and answers a
 *   FittedCall holding the encoded call and how it fits (CallFit).
 * - `run(fitted)`: a fitted call's one transaction, sent as it was fitted, answered as once answers, bound by the
 *   deadline of the call it runs in (CallDeadline); `fit` and `pack` lease nothing and send nothing, so no deadline
 *   bounds them. `once(input)` is `fit` then `run`.
 * - `pack({ params, units })`: a loader's units, each a facts record its member takes whole, packed in order into
 *   fitted calls under `params`, each the longest run of the next units whose flight fits (apply/pack.ts). A unit
 *   refused alone fails it as UnitRefused, at its position; two units each admitted alone that state different facts at
 *   one key fail it as UnitsConflict, naming both.
 * - `locks`: how one call holds the server's lock table (CallLocks): the entries its transaction holds beside its
 *   borrows and the declared bulk units it borrows, by which a loader sizes its calls so none escalates a bulk unit
 *   (`bulkKeys` in `@bjornpagen/grizzle/locks`).
 */
export interface ChangeFit<In, A, Ps, Key extends boolean, V, N extends string> {
	readonly locks: CallLocks
	fit<const I>(
		...input: CallArgs<I, In, InputCheckOf<I, In, A, Ps, Key>>
	): Effect.Effect<FittedCallOf<V>, CallError<N>>
	run(fitted: FittedCallOf<V>): Effect.Effect<V, CallError<N>, CallDeadline>
	pack(given: PackOf<In>): Stream.Stream<PackedCall<V>, CallError<N> | UnitRefused | UnitsConflict>
}

/** A call pack gives: the units it holds, `first` to `last` of the loader's, in order, and the call fitted. */
export interface PackedCall<V> {
	readonly first: number
	readonly last: number
	readonly call: FittedCallOf<V>
}

/** A FittedCall of a member whose once answers V: one member's fitted call is no other's. */
export type FittedCallOf<V> = FittedCall & Phantom<{ readonly value: Invariant<V> }>

/** What a change member's pack takes: its call's params, and its units, each a facts record of its input's. */
export type PackOf<In> = In extends { readonly params: infer P; readonly facts: infer F }
	? { readonly params: P; readonly units: Iterable<F> }
	: never

/**
 * What a ChangeSet's application answers: a committed one's outcome, the one a write member's call answers (live
 * WriteOutcome), `accepted` with each written relation's counts and the read-backs or `unchanged` with the read-backs;
 * laws rejected it, `refused` saying which and how grizzle decided them (types/changeset BrokenLaws), with the witness;
 * or a fact it inserts or puts lies outside the written world relation. A rejection names `every` law grizzle decides
 * refused it: each rule of a table's CHECKs a row you stated breaks, the one law of any other object grizzle's
 * statement or PostgreSQL names, or the laws one native object discharges together where it cannot tell them apart, as
 * a family's axis foreign key does every containment merged into it; and the `first` CHECK PostgreSQL reported where
 * the refused row is one only PostgreSQL computes (packages/grizzle/src/adapter/witness/classify.ts). A member's call
 * answers each refusal as its CallError (db/handles.ts writtenOf), so the committed arms are the one outcome type.
 */
export type ApplyOutcome<Reads> =
	| WriteOutcome<Reads, string>
	| {
			readonly _tag: "invariant-rejected"
			readonly refused: BrokenLaws
			readonly witness: Witness
	  }
	| { readonly _tag: "outside-world"; readonly relation: string }

/**
 * The outcome values' constructors, the ones the adapter answers with (adapter/outcomes), which type each outcome's
 * kind by what built it.
 */
export interface ApplyOutcomeConstructor {
	/**
	 * A committed application: `accepted` with `counts` when some relation's count is nonzero, and `unchanged`
	 * otherwise, each with the read-backs `reads`. The kind follows the counts alone.
	 */
	committed<Reads>(counts: WrittenCounts<string>, reads: Reads): WriteOutcome<Reads, string>
	/** A rejected application: the laws `refused` names and how grizzle decided them, with the `witness`. */
	invariantRejected(
		refused: BrokenLaws,
		witness: Witness
	): Extract<ApplyOutcome<never>, { readonly _tag: "invariant-rejected" }>
	/** An application a query entry refused: a fact its addition requested lies outside the world `relation`. */
	outsideWorld(relation: string): Extract<ApplyOutcome<never>, { readonly _tag: "outside-world" }>
}

/**
 * An index a plan node reads through, by its PostgreSQL name, one of its table's within its table's schema. A plan names
 * an index alone; `indexesOf(snapshot)` on @bjornpagen/grizzle/compile reads its key columns and why the installation
 * holds it from the snapshot.json a caller passes it.
 */
export interface PlanIndex {
	readonly name: string
}

/**
 * A function a Function Scan evaluates, as PostgreSQL's EXPLAIN (VERBOSE) names it: its schema and its name, a
 * declared function's in the installation's schema, one of PostgreSQL's in pg_catalog (unnest among them). Unlike a
 * relation, a function is not named by the served file, which names no function.
 */
export interface PlanFunction {
	readonly schema: string
	readonly name: string
}

/**
 * What a plan node reads or writes:
 * - `relation`: a relation's table, an authored or a stored derived relation's, by the relation's declared name as the
 *   login's served file names it, never parsed back from PostgreSQL's names, read whole or by a bitmap (Seq Scan,
 *   Bitmap Heap Scan), or written (Insert, Update, Delete, Merge);
 * - `index`: a relation read through one of its indexes, as the served file names both (Index Scan, Index Only Scan,
 *   Bitmap Index Scan);
 * - `function`: the one function a Function Scan evaluates (PlanFunction), a declared function's call or one of
 *   PostgreSQL's, as the unnest a field of a function's row is read by, or a ChangeSet's carrier of one column, whose
 *   rows are its setting's array (write/carriers/carriers.ts carrierRead);
 * - `none`: no relation and no one function, as a join, a sort, an aggregate, a scan of a CTE or of VALUES, or a
 *   Function Scan of several functions at once (ROWS FROM), which PostgreSQL names none of, a carrier of several
 *   columns among them.
 */
export type PlanTarget =
	| { readonly kind: "none" }
	| { readonly kind: "relation"; readonly relation: string }
	| { readonly kind: "index"; readonly relation: string; readonly index: PlanIndex }
	| { readonly kind: "function"; readonly function: PlanFunction }

/**
 * One node of PostgreSQL's plan of a statement: its node type as PostgreSQL names it ("Index Scan", "Hash Join", ...),
 * what it reads (PlanTarget), the planner's estimated startup and total cost, rows and row width, and its children in
 * PostgreSQL's order. Every other member PostgreSQL reports is dropped, so a Plan is one shape across server versions.
 */
export interface Plan {
	readonly node: string
	readonly on: PlanTarget
	readonly startupCost: number
	readonly totalCost: number
	readonly rows: number
	readonly width: number
	readonly children: ReadonlyArray<Plan>
}

/**
 * A node of a plan EXPLAIN ANALYZE ran: a Plan's members, then what the node did, its actual time to its first row
 * and to its last in milliseconds, the rows it returned and the loops it ran, the rows its filter, its join filter and
 * its index recheck removed (`removed`), each per loop as PostgreSQL averages them, the searches of an index it began in
 * all its loops (`searches`, one per descent from the index's root, as PostgreSQL's Index Searches counts them; none for
 * a node that reads no index), and the shared buffers it found in memory and read in. A node the run never reached ran
 * no loop. Every row it read is one it returned or one `removed` counts.
 */
export interface ExecutedPlan extends Omit<Plan, "children"> {
	readonly actual: {
		readonly startupMs: number
		readonly totalMs: number
		readonly rows: number
		readonly loops: number
		readonly removed: {
			readonly byFilter: number
			readonly byJoinFilter: number
			readonly byRecheck: number
		}
		readonly searches: number
	}
	readonly buffers: { readonly sharedHit: number; readonly sharedRead: number }
	readonly children: ReadonlyArray<ExecutedPlan>
}

/**
 * The planning of one statement's plan, as PostgreSQL's EXPLAIN (SUMMARY, MEMORY) reports it: its time in milliseconds,
 * and the memory the planner used and allocated, in kilobytes. An estimate's is a fresh planning of the statement's
 * generic plan, what a session's first call of it pays; an executed one's is its EXECUTE's, which plans the prepared
 * statement's generic plan once.
 */
export interface StatementPlanning {
	readonly ms: number
	readonly memory: { readonly usedKb: number; readonly allocatedKb: number }
}

/**
 * One statement a member sends, planned: the name its text is prepared under on every session (grizzle_ and its
 * SHA-256 in base32, as pg_prepared_statements and pg_stat_statements show it), its planning, and its plan's root node.
 * A statement's plan is its generic plan, PostgreSQL's plan of it for no values, under the call's advice: the plan every
 * session serves it by, since each runs at plan_cache_mode force_generic_plan, never one for the call's values.
 */
export interface StatementPlan {
	readonly statement: string
	readonly planning: StatementPlanning
	readonly plan: Plan
}

/** One statement a read member sends, its generic plan run under EXPLAIN ANALYZE with the call's values: its name, its
 * planning, its execution time in milliseconds, and its executed plan's root node. */
export interface ExecutedStatement {
	readonly statement: string
	readonly planning: StatementPlanning
	readonly executionMs: number
	readonly plan: ExecutedPlan
}

/** The shared buffers a relation's reads asked for: those found in memory (`hit`), and those read in (`read`). */
export interface MeasuredBlocks {
	readonly hit: number
	readonly read: number
}

/**
 * What a measured call did to one index of a table: the searches it began, one per descent of the index from its root
 * to a leaf (a range is one; an IN list of n keys descends at most n times, once per leaf page its keys lie on, as
 * PostgreSQL 19's B-tree scans an array of keys), the index entries they returned, the
 * table rows an index scan fetched through them, and the blocks they asked for.
 */
export interface IndexMeasure {
	readonly index: string
	readonly searches: number
	readonly entries: number
	readonly fetched: number
	readonly blocks: MeasuredBlocks
}

/**
 * What a measured call did to one table (a materialized view's among them), by its PostgreSQL schema and name, which
 * grizzle's installation names it by: its sequential scans and the rows they read (`scans`, `scanned`), the rows a
 * bitmap scan fetched from it (`fetched`), the rows it inserted, updated and deleted, the blocks its reads asked for,
 * and each of its indexes the call touched, by name in code-unit order. A table the call reached through its indexes
 * alone counts no scan of its own.
 */
export interface TableMeasure {
	readonly schema: string
	readonly table: string
	readonly scans: number
	readonly scanned: number
	readonly fetched: number
	readonly inserted: number
	readonly updated: number
	readonly deleted: number
	readonly blocks: MeasuredBlocks
	readonly indexes: ReadonlyArray<IndexMeasure>
}

/**
 * A measured call (MeasureOf): each table it touched, by schema then name in code-unit order, every counter what its
 * one transaction did, the deferred work COMMIT would do included. A table it never touched is absent.
 */
export interface CallMeasure {
	readonly tables: ReadonlyArray<TableMeasure>
}
