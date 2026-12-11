import { readJson } from "@bjornpagen/grizzle-text/chunks"
import { Effect, Result } from "effect"
import { snapshotUnread } from "#adapter/boundary/snapshot.ts"
import { fromEngine, readHost, toResult } from "#adapter/engine.ts"
import {
	projectedFile,
	type ServedRefusal,
	type SnapshotCompiled,
	servedEntryOf,
	snapshotCompiler
} from "#adapter/served/compile.ts"
import { builtLogin, ownLoginOver } from "#adapter/served/login.ts"
import {
	type ColdLogin,
	coldLogin,
	type LockedLogin,
	lockedLogin,
	type PlannedLogin,
	plannedLogin,
	type RealizedLogin,
	realizedLogin,
	type RealizedColdLogin,
	type RealizedPlansLogin,
	realizedColdLogin,
	realizedPlansLogin
} from "#adapter/served/planned.ts"
import { served } from "#adapter/served/served.ts"
import type { ServedClock, ServedLogin } from "#adapter/types/layer.ts"
import {
	type AnyLogin,
	type AnyWorkload,
	type ClockSource,
	type CompileError,
	defect,
	Engine,
	malformedDescription,
	movedClock,
	once,
	SourceLoc,
	transactionClock
} from "#compiler/plan/common.ts"
import { type CallStatements, servedStatements } from "#compiler/plan/migration.ts"
import { type ParsedWorkload, parseWorkload } from "#compiler/plan/read.ts"
import { type InstalledIndexes, snapshotIndexes } from "#compiler/plan/serve.ts"

export type { ServedRefusal } from "#adapter/served/compile.ts"
export type { WorkloadPlace } from "#compiler/plan/change.ts"
export type {
	ColdLogin,
	LockedLogin,
	PlannedLogin,
	PlannedQueries,
	MemberCallRun,
	RealizedColdLogin,
	RealizedLogin,
	RealizedPlansLogin,
	RealizedQueries
} from "#adapter/served/planned.ts"
export type { PhysicalReason as IndexReason } from "#compiler/plan/common.ts"
export type {
	BorrowLock,
	CallStatements,
	HeldContext,
	SentStatement,
	SentStep
} from "#compiler/plan/migration.ts"
export type {
	SnapshotIndexKey,
	InstalledIndexes,
	LawColumnHolds,
	OrderedSnapshotIndexKey,
	SnapshotIndex
} from "#compiler/plan/serve.ts"

/**
 * The workloads a compile is given in place of its login's own, each parsed once where it is given (engine
 * program/workload/value.ts parseWorkload), or the refusal at the compile's own name of a value workload(...) did not
 * build.
 */
const parsedWorkloads = (
	caller: string,
	workloads: ReadonlyArray<unknown>
): Engine.Result<ReadonlyArray<ParsedWorkload>, CompileError> => {
	const parsed: Array<ParsedWorkload> = []
	for (const [i, w] of workloads.entries()) {
		const workload = parseWorkload(w)
		if (workload === undefined) {
			return Engine.err(
				malformedDescription(
					SourceLoc(caller, ["workloads", String(i)]),
					"a workload built by workload(...)"
				)
			)
		}
		parsed.push(workload)
	}
	return Engine.ok(parsed)
}

/** The refusal of the login's compile itself, at the login. */
const atLogin = (error: ServedRefusal["error"]): ServedRefusal => ({
	place: { kind: "login" },
	error
})

/**
 * The compiles of one login under one snapshot (`servedCompiler`), each of the login with workloads of its own in place
 * of its own: compileServed's, compileServedMoved's and plannedQueriesOf's, each refused where its own call is refused
 * and compiling to what its own call compiles to. What every compile of the login under the snapshot reads alike, the
 * login owned over its base, the snapshot read at its level, and the artifacts, borrow facts and each role's view and
 * reader over every set of served imports its workloads reach (adapter/served/compile.ts SnapshotCompiler), is made
 * once for all of them, where each call made its own: what a test that compiles a login's programs one at a time under
 * its snapshot holds. A compile served as a login's type is served as L, the type of the compiler's one login.
 */
export interface ServedCompiler<L extends AnyLogin> {
	readonly compileServed: (
		workloads: ReadonlyArray<AnyWorkload>
	) => Effect.Effect<ServedLogin<L, "transaction">, ServedRefusal>
	readonly compileServedMoved: (
		workloads: ReadonlyArray<AnyWorkload>
	) => Effect.Effect<ServedLogin<L, "moved">, ServedRefusal>
	readonly plannedQueriesOf: (
		workloads: ReadonlyArray<AnyWorkload>
	) => Effect.Effect<PlannedLogin, ServedRefusal>
	/** What a session's first call of each program compiles and plans (adapter/served/planned.ts coldLogin). */
	readonly coldPlansOf: (
		workloads: ReadonlyArray<AnyWorkload>
	) => Effect.Effect<ColdLogin, ServedRefusal>
	/** The relations one call of each program locks (adapter/served/planned.ts lockedLogin). */
	readonly lockedRelationsOf: (
		workloads: ReadonlyArray<AnyWorkload>
	) => Effect.Effect<LockedLogin, ServedRefusal>
	/** Each change member's count of one call as it ran (adapter/served/planned.ts realizedLogin), which a test holds a
	 * call's measured entries equal to, beside its bound (`plannedQueriesOf`). */
	readonly realizedQueriesOf: (
		workloads: ReadonlyArray<AnyWorkload>
	) => Effect.Effect<RealizedLogin, ServedRefusal>
	/** What a session's calls of each role leave its backend holding of the bodies and plans grizzle compiles
	 * (adapter/served/planned.ts realizedPlansLogin), which a test holds a warmed session's plan contexts equal to. */
	readonly realizedPlansOf: (
		workloads: ReadonlyArray<AnyWorkload>
	) => Effect.Effect<RealizedPlansLogin, ServedRefusal>
	/** What a session's first call of each member made PostgreSQL compile and plan as it ran
	 * (adapter/served/planned.ts realizedColdLogin), which a test holds a first call's plans equal to. */
	readonly realizedColdPlansOf: (
		workloads: ReadonlyArray<AnyWorkload>
	) => Effect.Effect<RealizedColdLogin, ServedRefusal>
	/** Every way a call of each program runs, with the statements it sends (`StatementsLogin`). */
	readonly statementsOf: (
		workloads: ReadonlyArray<AnyWorkload>
	) => Effect.Effect<StatementsLogin, ServedRefusal>
}

/**
 * Each role of a login, by its name, each member of its workload by its name, with every way a call of it runs
 * (CallStatements): a read's statement, a paged read's and each of its windows' pages, a ChangeSet's each variant with
 * the lock kinds it borrows, each with the advice its transaction is planned under and the statements it sends, each
 * with its prepared name and text.
 */
export type StatementsLogin = ReadonlyMap<
	string,
	ReadonlyMap<string, ReadonlyArray<CallStatements>>
>

/** The compile's clock of a served login's clock (ServedClock): what each reading of the database's clock counts from. */
const clockSources: { readonly [C in ServedClock]: ClockSource } = {
	transaction: transactionClock,
	moved: movedClock
}

/**
 * The compiles of `login` under `snapshot` (ServedCompiler): `login` owned over its base once, where its first compile
 * reads it, and a value login(...) did not build refused at each compile, called by the compile's own name.
 */
export const servedCompiler = <L extends AnyLogin>(
	login: L,
	snapshot: unknown
): ServedCompiler<L> => {
	const compiler = once(() => {
		const built = builtLogin(login)
		return built === undefined
			? undefined
			: Engine.map(
					Engine.flatMap(built.base.content.owned(), (base) => ownLoginOver(built, base)),
					(owned) => snapshotCompiler({ login: built, owned }, snapshot)
				)
	})
	const compiled = (
		caller: string,
		workloads: ReadonlyArray<AnyWorkload>,
		clock: ClockSource
	): Effect.Effect<SnapshotCompiled, ServedRefusal> =>
		Effect.suspend(() => {
			const over = compiler()
			if (over === undefined) {
				return Effect.fail(
					atLogin(malformedDescription(SourceLoc(caller, []), "a login built by login(...)"))
				)
			}
			const parsed = parsedWorkloads(caller, workloads)
			if (!parsed.ok) {
				return Effect.fail(atLogin(parsed.error))
			}
			return fromEngine(over).pipe(
				Effect.mapError(atLogin),
				Effect.flatMap((c) => c.compiled(parsed.value, clock))
			)
		})
	const servedLogin = <C extends ServedClock>(
		caller: string,
		workloads: ReadonlyArray<AnyWorkload>,
		clock: C
	): Effect.Effect<ServedLogin<L, C>, ServedRefusal> =>
		compiled(caller, workloads, clockSources[clock]).pipe(
			Effect.flatMap(servedEntryOf),
			Effect.map((entry) => {
				const read = readJson(entry.text)
				if (!read.ok) {
					defect(`the compile's own served file reads as JSON: ${read.error.expected}`)
				}
				const servedOwn = served<L, C>(read.value, login.name, clock)
				if (Result.isFailure(servedOwn)) {
					defect(`the compile's own served file is a served file: ${servedOwn.failure.message}`)
				}
				return servedOwn.success
			})
		)
	return {
		compileServed: (workloads) => servedLogin("compileServed", workloads, "transaction"),
		compileServedMoved: (workloads) => servedLogin("compileServedMoved", workloads, "moved"),
		plannedQueriesOf: (workloads) =>
			Effect.map(compiled("plannedQueriesOf", workloads, transactionClock), plannedLogin),
		lockedRelationsOf: (workloads) =>
			Effect.map(compiled("lockedRelationsOf", workloads, transactionClock), lockedLogin),
		coldPlansOf: (workloads) =>
			Effect.map(compiled("coldPlansOf", workloads, transactionClock), coldLogin),
		realizedQueriesOf: (workloads) =>
			Effect.map(compiled("realizedQueriesOf", workloads, transactionClock), realizedLogin),
		realizedPlansOf: (workloads) =>
			Effect.map(compiled("realizedPlansOf", workloads, transactionClock), realizedPlansLogin),
		realizedColdPlansOf: (workloads) =>
			Effect.map(compiled("realizedColdPlansOf", workloads, transactionClock), realizedColdLogin),
		statementsOf: (workloads) =>
			compiled("statementsOf", workloads, transactionClock).pipe(
				Effect.flatMap(projectedFile),
				Effect.map(servedStatements)
			)
	}
}

/**
 * compileServed(login, snapshot, workloads): the served login `login` with `workloads` in place of its own, compiled in
 * process by the one compile `grizzle generate` commits and `grizzle check` holds the committed file to
 * (adapter/served/compile.ts snapshotServedEntry), under `snapshot`, the JSON value of the snapshot.json the file is
 * committed beside, as an import of it yields it, and served as `login`'s own type, as its generated served module
 * serves the committed file: what DbLayer.make takes.
 *
 * It is an application's test's way to a program the login's committed workload does not hold: compile it into a served
 * login of its own over the database's snapshot, then serve it. `workloads` is `login.workload` for the login's own
 * file. A value login(...) did not build, a base that does not compile, a role the snapshot's installation does not
 * install (UninstalledRole: a login or a role no configuration lists has no grants and no views, so list it and run
 * grizzle generate), a program that does not compile for a role it runs on, and a live read whose footprint the
 * snapshot's live source does not decode, so that a watch of it would miss its changes (UncoveredRead, a snapshot of an
 * installation migrated without the program's workload), are each its ServedRefusal, naming where the compile refused;
 * an answered read (workload answered), which no change wakes, needs none of the source.
 */
export const compileServed = <L extends AnyLogin>(
	login: L,
	snapshot: unknown,
	workloads: ReadonlyArray<AnyWorkload>
): Effect.Effect<ServedLogin<L, "transaction">, ServedRefusal> =>
	servedCompiler(login, snapshot).compileServed(workloads)

/**
 * compileServedMoved(login, snapshot, workloads): compileServed's login `login` with `workloads`, compiled for a moved
 * clock (engine ir/clock.ts movedClock): every clocked read and every ChangeSet of it declares the clock's stated
 * instant and reads each instant of the database's clock, its clocked parameters' and its stamps' alike, as it, which a
 * Db over a moved clock states at each call (Db.openMoved). A test's login alone, of the moved clock (ServedClock
 * `moved`): served by its DbLayer as any served login is, its layer serving moved Dbs alone and its roles opened by
 * Db.openMoved alone, so a test reads a time-dependent law, and stamps its rows, at exactly the instant it states, and
 * neither its file nor a production one is the other's Db's. Every other program compiles as compileServed compiles it.
 */
export const compileServedMoved = <L extends AnyLogin>(
	login: L,
	snapshot: unknown,
	workloads: ReadonlyArray<AnyWorkload>
): Effect.Effect<ServedLogin<L, "moved">, ServedRefusal> =>
	servedCompiler(login, snapshot).compileServedMoved(workloads)

/**
 * plannedQueriesOf(login, snapshot, workloads): the bound of the pg_stat_statements entries one call of each program of
 * `login` with `workloads` in place of its own makes, under `snapshot`, the JSON value of the snapshot.json the login's
 * served file is committed beside, by each role of the login, by its name, then each member of its workload, by its
 * name (adapter/served/planned.ts PlannedLogin): every statement a call sends as the user it runs as, a session's
 * first call's stand-ups and its frame among them, and every query PostgreSQL plans behind them, each function body,
 * trigger, referential action and row check the call reaches, as the snapshot records the installation's planned
 * queries (engine physical/planned/graph.ts), each a pg_stat_statements entry of its own user, query id and level
 * (engine program/planned.ts). A test that measures a call's statements by pg_stat_statements, resetting it before each
 * call, sizes pg_stat_statements.max by it: no call makes more entries than its member's bound. A member whose call
 * reaches an application's declared function, whose body grizzle never reads, has none (PlannedQueries `declared`).
 * It compiles the login under the snapshot as compileServed does, and is refused where compileServed is.
 */
export const plannedQueriesOf = (
	login: AnyLogin,
	snapshot: unknown,
	workloads: ReadonlyArray<AnyWorkload>
): Effect.Effect<PlannedLogin, ServedRefusal> =>
	servedCompiler(login, snapshot).plannedQueriesOf(workloads)

/**
 * lockedRelationsOf(login, snapshot, workloads): the relations one call of each program of `login` with `workloads` in
 * place of its own locks and keeps to its transaction's end, under `snapshot`, by each role of the login, by its name,
 * then each member of its workload, by its name (adapter/served/planned.ts LockedLogin): each table and view the call
 * reaches, its prologue's, its own statements' and those of every function body, trigger, judge, upkeep and foreign
 * key's check behind them as the snapshot records the installation's planned queries, with the indexes of each it keeps
 * and the TOAST relations of each table it writes, and their counts (engine program/planned.ts lockedRelations): the
 * most a call's transaction holds at its COMMIT, as a session that plans each statement holds them (`cold`) and as one
 * that runs each statement's cached plan does (`warm`), against PostgreSQL's fast-path slots, past which each further
 * lock takes the lock manager's partition lock. A member whose call reaches an application's declared function, whose body grizzle never reads, counts what
 * grizzle compiles alone, `partial`, naming each such function, which may lock a system catalog besides. It compiles
 * the login under the snapshot as compileServed does, and is refused where compileServed is.
 */
export const lockedRelationsOf = (
	login: AnyLogin,
	snapshot: unknown,
	workloads: ReadonlyArray<AnyWorkload>
): Effect.Effect<LockedLogin, ServedRefusal> =>
	servedCompiler(login, snapshot).lockedRelationsOf(workloads)

/**
 * coldPlansOf(login, snapshot, workloads): what a session's first call of each program of `login` with `workloads` in
 * place of its own makes PostgreSQL compile and plan, under `snapshot`, by each role of the login, by its name, then
 * each member of its workload, by its name (adapter/served/planned.ts ColdLogin): `plans`, its frame's queries, its own
 * statements and every expression of each PL/pgSQL body and statement of each other body behind them, each planned
 * once a session, and `compiles`, the PL/pgSQL bodies it compiles, a trigger's once per trigger (engine
 * program/planned.ts coldPlans): what a call on a fresh connection pays before it runs. A member whose call reaches an
 * application's declared function, whose body grizzle never reads, has none (`declared`). It compiles the login under
 * the snapshot as compileServed does, and is refused where compileServed is.
 */
export const coldPlansOf = (
	login: AnyLogin,
	snapshot: unknown,
	workloads: ReadonlyArray<AnyWorkload>
): Effect.Effect<ColdLogin, ServedRefusal> => servedCompiler(login, snapshot).coldPlansOf(workloads)

/**
 * realizedQueriesOf(login, snapshot, workloads): each change member's count of one call of it as it ran
 * (adapter/served/planned.ts RealizedLogin), by role and member as plannedQueriesOf gives its bound, of the variant its
 * Db's claims select: given whether the call is a session's first and its outcome with the writes it made and the
 * texts it sent (engine program/planned.ts PlannedRealization), the entries it makes, exactly where the snapshot's
 * planned queries decide every branch the call meets; a read's is its bound. It compiles the login under the snapshot
 * as compileServed does, and is refused where compileServed is.
 */
export const realizedQueriesOf = (
	login: AnyLogin,
	snapshot: unknown,
	workloads: ReadonlyArray<AnyWorkload>
): Effect.Effect<RealizedLogin, ServedRefusal> =>
	servedCompiler(login, snapshot).realizedQueriesOf(workloads)

/**
 * realizedPlansOf(login, snapshot, workloads): what calls made in order on one session of each role of `login` with
 * `workloads` in place of its own leave the session's backend holding of the bodies and plans grizzle compiles
 * (adapter/served/planned.ts RealizedPlansLogin), under `snapshot`: given each call's member, its Db's claims and its
 * realization (engine program/planned.ts PlannedRealization), each PL/pgSQL body the calls compile, each expression of
 * each they plan, and each body planned without compiling, once a session (engine program/planned.ts RealizedPlans).
 * It compiles the login under the snapshot as compileServed does, and is refused where compileServed is.
 */
export const realizedPlansOf = (
	login: AnyLogin,
	snapshot: unknown,
	workloads: ReadonlyArray<AnyWorkload>
): Effect.Effect<RealizedPlansLogin, ServedRefusal> =>
	servedCompiler(login, snapshot).realizedPlansOf(workloads)

/**
 * realizedColdPlansOf(login, snapshot, workloads): what a session's first call of each member of each role of `login`
 * with `workloads` in place of its own made PostgreSQL compile and plan as it ran (adapter/served/planned.ts
 * RealizedColdLogin), under `snapshot`: given the claims of its Db and its realization (engine program/planned.ts
 * PlannedRealization). It compiles the login under the snapshot as compileServed does, and is refused where
 * compileServed is.
 */
export const realizedColdPlansOf = (
	login: AnyLogin,
	snapshot: unknown,
	workloads: ReadonlyArray<AnyWorkload>
): Effect.Effect<RealizedColdLogin, ServedRefusal> =>
	servedCompiler(login, snapshot).realizedColdPlansOf(workloads)

/**
 * statementsOf(login, snapshot, workloads): every way a call of each program of `login` with `workloads` in place of
 * its own runs, read off the served file compileServed serves (StatementsLogin), by each role of the login, by its
 * name, then each member of its workload, by its name: a read's or a key's one statement; a paged read's whole read
 * and each window's page; a ChangeSet's each variant, for the fill contexts it holds, with the lock kinds its flight
 * borrows in the order it takes them, the ranks its lock placeholders bind (BorrowLock); each with the advice its
 * transaction is planned under and the statements it sends inside it in order (SentStatement), each with the name it is
 * prepared under, its text and what it is, a single statement by its every unit. A test or a budget that plans,
 * explains or counts what a call sends, or asks what it borrows, reads it here, never by walking a served file. A call's frame, the login's
 * fence, prologue and COMMIT, is none of them. It compiles the login under the snapshot as compileServed does, and is
 * refused where compileServed is.
 */
export const statementsOf = (
	login: AnyLogin,
	snapshot: unknown,
	workloads: ReadonlyArray<AnyWorkload>
): Effect.Effect<StatementsLogin, ServedRefusal> =>
	servedCompiler(login, snapshot).statementsOf(workloads)

/**
 * indexesOf(snapshot): every index the installation holds, by the declared name of the relation whose table holds
 * it, then by the index's name (a plan node's `on.relation` and `on.index.name`), read from
 * `snapshot`, the JSON value an import of the snapshot.json the login's served file was generated beside yields. Each
 * index is whether it orders its keys, its keys in key order and the reasons the snapshot's manifest records for it
 * (SnapshotIndex): an ordered index (a B-tree) gives each key its direction, ascending or descending, and an unordered
 * one (GiST, HNSW, hash) none; a key is a field of the relation, by its declared name, or a law column, by what it holds
 * (LawColumnHolds) and the laws it is added for, or a suffix or computed key over them; a reason is a law the
 * index serves by its identity, a RefusedLaw's `id`, the workload's access, a derived relation's key by the laws its
 * proof rests on, or the enforcement of a declaration, in words (IndexReason). A served file names an index alone, so
 * a plan carries none of this and a running application pays nothing for it at startup; a caller that wants it passes
 * the snapshot it holds, and nothing is read from a file or kept. A value whose reading throws, a snapshot.json of
 * another format, or one `grizzle generate` has not written since its indexes joined it, is refused.
 */
export const indexesOf = (snapshot: unknown): Result.Result<InstalledIndexes, CompileError> =>
	readHost(snapshotUnread(), () => toResult(snapshotIndexes(snapshot)))
