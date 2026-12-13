import { defined } from "@bjornpagen/grizzle-text/base/invariant"
/**
 * The bound of the pg_stat_statements entries one call of a served program makes (docs/reads-and-writes.md "A call's planned queries are
 * bounded"): every statement the call sends, by the user it runs as, and every query PostgreSQL plans behind them, which the
 * installation's planned queries record (physical/planned/graph.ts PlannedGraph) and a walk from the call's own
 * statements reaches: the functions they call, the views and policies they read, the domains they cast to, the
 * triggers, referential actions and row checks of the relations they write, and so on from each of those.
 *
 * pg_stat_statements keys an entry by its user, its database, its query id and whether it ran at the top level
 * (REL_19_0 contrib/pg_stat_statements pgssHashKey, `toplevel`), and counts each execution of it as a call. The bound
 * counts the entries a call executes, those its calls count, never one its planning alone makes: a statement planned
 * as one user and run as another, a PL/pgSQL simple expression (physical/planned/graph.ts `executed`), which runs
 * outside the executor. So a call's entries are, on a session's first call, as a Db sends them (adapter wire/batch.ts,
 * apply/stand-up.ts, wire/pool.ts):
 *
 * - its session's read of its reap window and its seal (deploy/ledger/ledger.ts sealQuery), as the login's own user, the
 *   session's (served/forms.ts ServedSession), the seal's queries as the installation's owner, its definer;
 * - BEGIN and the ledger's fence (deploy/ledger/ledger.ts fenceQuery), as the login, before its prologue enters the role; the prologue's
 *   statement, run as the role it enters (deploy/ledger/ledger.ts enterQuery); COMMIT, as the
 *   role, and a write's ROLLBACK, as the login, which its failed flight sends, a read's one flight sending none; a
 *   stand-up's transaction sends the same texts; and a
 *   refused write's diagnosis (adapter apply/run.ts diagnosedWitness), its statements again, its witness query and the
 *   ROLLBACK that ends it, both as the role;
 * - a write's stages: each stage's creation and grant, as the login before its BEGIN, on a session's first call; each
 *   stage's COPY, as the role, on every call, and its settings over nothing first where its flight sets any;
 * - each statement it can send as the role: a write's stand-ups' calls, each of its statements in every form one call
 *   can send (`statementTexts`), and each read-back sent behind them; a read's one statement;
 * - every query the walk reaches from those statements: a definer function's as the installation's owner, an invoker's
 *   as its caller, a trigger's and a referential action's as the owner, each at the top level where it fires at COMMIT.
 *
 * It is an upper bound: two queries the graph names apart may be one query id, and it counts every branch a body may
 * take, a refusal's among them. A call that reaches an application's declared function, whose body grizzle never reads,
 * has no bound (`declared`).
 */
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { PlanAdvice } from "#compiler/core/advice.ts"
import { compareStrings } from "#compiler/core/order.ts"
import {
	type IndexDemand,
	joinDemand,
	joinLock,
	noIndexes,
	noPins,
	type PlannedBody,
	type PlannedGraph,
	type PlannedHolds,
	type PlannedLock,
	type PlannedReach,
	type PlannedReachKey,
	type PlannedTrigger,
	pinsOf,
	reachLocks,
	type ScanPins
} from "#compiler/physical/planned/graph.ts"
import type { LockTable, SqlStatement } from "#compiler/sql/ast.ts"
import type { PlanResolver } from "#compiler/sql/index-ref.ts"
import { joinPlans, plannedPlan, type ReadPlan } from "#compiler/sql/plan.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { type Reach, ReachOf, type WriteEvent } from "#compiler/sql/reach.ts"
import type { AccessIndexRequest } from "#compiler/sql/requests.ts"
import { transactionLocks } from "#compiler/write/borrow/function.ts"
import type { ServableWrite } from "#compiler/write/program/served.ts"

/**
 * The users a call's entries run as: the login's own, its session user (`login`); the role its prologue enters (`role`);
 * the installation's owner, every definer function's, table's and referential action's (`owner`).
 */
const plannedUsers = ["login", "role", "owner"] as const

/** A user a call's entries run as (plannedUsers). */
export type PlannedUser = (typeof plannedUsers)[number]

/** A count of entries at the top level, as pg_stat_statements' `toplevel` keys them, and below it. */
export interface Levels {
	readonly top: number
	readonly nested: number
}

/** The entries one call can make at most (`queries`), and that many by the user each runs as and its level (`by`), as
 * pg_stat_statements keys them. */
export interface PlannedEntries {
	readonly queries: number
	readonly by: { readonly [U in PlannedUser]: Levels }
}

/**
 * The entries of one call by its outcome: one that succeeds (`succeeds`), which runs no RAISE and sends no refusal's
 * statements, and one refused (`refused`), which plans the options of the one RAISE that ends it and, a write's,
 * sends its failed flight's ROLLBACK and its diagnosis.
 */
export interface PlannedOutcomes {
	readonly succeeds: PlannedEntries
	readonly refused: PlannedEntries
}

/**
 * The bound of one call's pg_stat_statements entries: `bounded`, a member's first call on a session (`first`), which
 * counts the session's reap window's read and its seal, sent at its first lease, and the first run of each prepared
 * utility statement it sends, and each later call of the member on the session (`warm`), which counts none of them,
 * the hot path, each by its outcome (PlannedOutcomes); or `declared`, where it reaches an application's
 * declared functions, by their printed names, whose bodies' queries grizzle cannot count.
 */
export type PlannedQueries =
	| {
			readonly kind: "bounded"
			readonly first: PlannedOutcomes
			readonly warm: PlannedOutcomes
			/**
			 * The foreign keys whose check of each row the call writes probes their referenced key's index beside its
			 * entries, each a descent and a FOR KEY SHARE lock of the row it finds for every written row, which plans no
			 * query and so makes no entry (PlannedTrigger `probes`): a call writing n rows under them makes n of each.
			 */
			readonly probes: number
	  }
	| { readonly kind: "declared"; readonly functions: NonEmptyReadonlyArray<string> }

/**
 * One call as the bound reads it: its frame, a read's or a write's, the write's last statement where it sends one
 * (runtime/write/flight.ts WriteImmediate); the texts
 * its own statements can send at most past the frame; what those statements reach; and how their transaction's advice
 * pins each scan of them (ScanPins, `servedPins`).
 */
export interface PlannedCall {
	readonly frame:
		| { readonly kind: "read" }
		| {
				readonly kind: "write"
				readonly immediate: boolean
				/** How many stages its statements read (ServableWrite `stages`), each copied once a call. */
				readonly stages: number
				/** Whether its flight sets its settings over nothing (ServableWrite `nothingRecorded`). */
				readonly settings: boolean
		  }
	readonly texts: number
	readonly reach: Reach
	readonly pins: ScanPins
}

/**
 * A statement a call's frame sends (see the header), by what PostgreSQL makes of it: a query it plans, or a utility
 * statement it runs unplanned (BEGIN, COMMIT, ROLLBACK, LOCK, SET CONSTRAINTS), each a pg_stat_statements entry alike.
 */
interface FrameStatement {
	readonly statement: string
	readonly kind: "query" | "utility"
}

const queryStatement = (statement: string): FrameStatement => ({ statement, kind: "query" })
const utilityStatement = (statement: string): FrameStatement => ({ statement, kind: "utility" })

/** How many of `frame`'s statements PostgreSQL plans (FrameStatement `query`). */
const queriesOf = (frame: ReadonlyArray<FrameStatement>): number =>
	frame.filter((s) => s.kind === "query").length

/**
 * The pins of a served member's statements (ScanPins): their plans, `plans`, joined as their transaction's advice
 * joins them, each read resolved by `resolve`, the installation's, which resolved them as the member's advice was
 * printed, under the installation's advice `advice` (physical/planned/graph.ts pinsOf).
 */
export const servedPins = (
	plans: ReadonlyArray<ReadPlan<AccessIndexRequest>>,
	resolve: PlanResolver,
	advice: PlanAdvice
): ScanPins => pinsOf(plannedPlan(joinPlans(plans), resolve), advice)

/** The statements a session's first call sends at the top level as the login before its own (see the header), at the
 * session's first lease (the shell's wire/pool.ts firstRead): its reap window's read and its seal. */
const sessionFrame = [queryStatement("the reap window's read"), queryStatement("the seal")] as const

/**
 * The prepared utility statements a call's frame sends at the top level as the login, each counted at its first run in
 * the session alone: pg_stat_statements zeroes the query id of a utility statement's cached plan as it first runs it
 * and never restores it (REL_19_0 contrib/pg_stat_statements/pg_stat_statements.c pgss_ProcessUtility), so a later run
 * of the prepared statement stores no call. The fence, the ledger's lock (the shell's wire/batch.ts prologue `fence`).
 */
const preparedLoginFrame = [utilityStatement("the fence")] as const

/** The statements every call's frame runs at the top level as the login, each a simple query parsed afresh each time:
 * BEGIN; its prologue is planned as the login, which makes no call of it there, and runs as the role (`roleFrame`).
 * A read sends no ROLLBACK: its one flight ends at COMMIT, which a failed statement's transaction answers ROLLBACK
 * (the shell's wire/batch.ts runFramed, reader/stream.ts). */
const loginFrame = [utilityStatement("BEGIN")] as const

/**
 * The statements a session's first call of a write sends at the top level as the login for each stage its statements
 * read, before its BEGIN (the shell's wire/session.ts): the stage's creation and its grant (sql/print.ts
 * printStageCreate), each a utility statement of its own text; the ledger's fence it runs first is the frame's
 * (`preparedLoginFrame`), one entry.
 */
const stageFrame = [
	utilityStatement("the stage's creation"),
	utilityStatement("its grant")
] as const

/**
 * The statements every call of a write sends as the role for each stage its statements read: the stage's COPY, a
 * utility statement (the shell's apply/run.ts writtenStatements).
 */
const stageCopy = [utilityStatement("the stage's COPY")] as const

/** The statement a call of a write that copies a stage sends first as the role, where its flight sets any setting: its
 * settings over nothing (runtime/write/flight.ts NothingRecorded), a query. */
const settingsFrame = [queryStatement("its settings over nothing")] as const

/** The statements a refused write sends at the top level as the login beside the frame's: the ROLLBACK its diagnosis
 * flight ends its transaction with (the shell's apply/run.ts unmatchedWitness, hiddenOccupant). */
const refusedLoginFrame = [utilityStatement("a failed flight's ROLLBACK")] as const

/** The statements every call's frame sends at the top level as the role: the prologue's run and COMMIT. */
const roleFrame = [queryStatement("the prologue's run"), utilityStatement("COMMIT")] as const

/** The statements a refused write sends as the role beside the frame's: its diagnosis query and the ROLLBACK that ends
 * its flight (adapter apply/run.ts diagnosedWitness). */
const refusedFrame = [
	queryStatement("the diagnosis query"),
	utilityStatement("the diagnosis's ROLLBACK")
] as const

/** A call's outcome (PlannedOutcomes). */
type Outcome = keyof PlannedOutcomes

/** Which call of a member on a session a bound is of: its first, or any later one (PlannedQueries `first`, `warm`). */
export type CallOf = "first" | "warm"

/**
 * The top-level entries a call's frame makes, one a statement it runs whose run pg_stat_statements counts (see the
 * header): as the login, `loginFrame`'s, a first call's `sessionFrame`'s and `preparedLoginFrame`'s, and a refused
 * write's `refusedLoginFrame`'s; as the role, `roleFrame`'s, a write's first call's SET CONSTRAINTS IMMEDIATE where it
 * sends one, a prepared utility statement counted at its first run alone as the fence is, and a refused write's
 * `refusedFrame`'s.
 */
const frameEntries = (
	frame: PlannedCall["frame"],
	of: CallOf,
	outcome: Outcome
): { readonly login: number; readonly role: number } => {
	const first = of === "first"
	const login = loginFrame.length + (first ? sessionFrame.length + preparedLoginFrame.length : 0)
	switch (frame.kind) {
		case "read":
			return { login, role: roleFrame.length }
		case "write": {
			const refused = outcome === "refused"
			return {
				login:
					login +
					(first ? frame.stages * stageFrame.length : 0) +
					(refused ? refusedLoginFrame.length : 0),
				role:
					roleFrame.length +
					frame.stages * stageCopy.length +
					(frame.settings && frame.stages > 0 ? settingsFrame.length : 0) +
					(first && frame.immediate ? 1 : 0) +
					(refused ? refusedFrame.length : 0)
			}
		}
	}
}

/**
 * The reserve of a call of the served write `write` (runtime/write/flight.ts ServedWrite `reserve`): the entries of the
 * server's lock table its transaction may hold at once beside its borrows, which the escalating borrow function keeps
 * the call's borrows under max_locks_per_transaction less (write/borrow/function.ts): each relation a session's first
 * call locks, its seal's among them, with the indexes it keeps cold (lockedRelations' `cold`, `compiledLocks`), every
 * index of a relation it writes, which an INSERT or an UPDATE opens while it runs though a plain INSERT releases them at
 * its end (execIndexing.c ExecOpenIndices, ExecCloseIndices), and the TOAST relations of each, any of which may stand in
 * the shared table rather than a fast-path slot, where its group of slots is full or a strong lock of its hash partition
 * moved it there (lock.c FastPathTransferRelationLocks), a declared function it reaches locking none of the
 * installation's; the TOAST relations of one table it reads and writes none of, which a read of a value stored out of
 * line holds while it reads it alone, one such read at a time (detoast.c toast_fetch_datum); and the server's own locks
 * of a transaction (write/borrow/function.ts transactionLocks). The cold
 * demand reads no advice, so the call's scans are walked unpinned (`noPins`).
 */
export const writeReserve = (
	graph: PlannedGraph,
	session: PlannedSession,
	write: ServableWrite
): number => {
	const met = [
		...walkedOf(graph, session, writeCall(write, noPins), "first", "every").relations
	].map(([relation, m]) => ({
		m,
		planned: defined(graph.relations[relation], `${relation}, a relation the installation holds`)
	}))
	const kept = met.reduce(
		(sum, { m, planned }) =>
			sum +
			1 +
			(m.written ? planned.indexes : demandCount(m.lock.cold, planned.indexes)) +
			(m.written ? planned.toast : 0),
		0
	)
	/** A read of a value stored out of line, which holds its table's TOAST relations while it reads it alone. */
	const fetched = met.reduce(
		(most, { m, planned }) => Math.max(most, m.written ? 0 : planned.toast),
		0
	)
	return kept + fetched + transactionLocks
}

/** One call of a served write (see the header): its statements and its read-backs sent behind them, their scans pinned
 * by `pins`, its plan's (`servedPins`). */
export const writeCall = (write: ServableWrite, pins: ScanPins): PlannedCall => ({
	frame: {
		kind: "write",
		immediate: write.immediate.kind === "set",
		stages: write.stages.length,
		settings: write.nothingRecorded.kind === "set"
	},
	texts: write.statements.length + write.readBacks.filter((r) => r.carried.kind === "sent").length,
	reach: write.reach,
	pins
})

/**
 * One call of a served read, which sends one of `statements`: a read's or a key's one statement, a paged read's one
 * window's (adapter page/execute.ts windowStatement), each its own text, so a call sends one text, and reaches what
 * any of them reaches.
 */
export const readCall = (
	statements: NonEmptyReadonlyArray<SqlStatement>,
	pins: ScanPins
): PlannedCall => {
	const reach = new ReachOf()
	for (const s of statements) {
		reach.statement(s)
	}
	return { frame: { kind: "read" }, texts: 1, reach: reach.reach(), pins }
}

/** Whether `trigger` fires for a write's `event`: its event's, and an update of a column it names, if it names any. */
const fires = (trigger: PlannedTrigger, event: WriteEvent): boolean => {
	if (trigger.event !== event.kind) {
		return false
	}
	return (
		event.kind !== "update" ||
		trigger.columns.length === 0 ||
		event.columns.some((c) => trigger.columns.includes(c))
	)
}

/** A reach of a Db's own statements, as the graph's walk reads one, their scans pinned by `pins` (ScanPins). */
const plannedOf = (r: Reach, pins: ScanPins): PlannedReach => ({
	queries: [],
	raises: [],
	calls: [...r.calls],
	reads: [...r.relations],
	types: [...r.types],
	writes: r.writes,
	locks: reachLocks(r, pins),
	guarded: []
})

/**
 * The walk of the graph from a call's statements: each query it reaches, as pg_stat_statements keys its entry, by its
 * user, its level and its number in the graph, the queries of each user and level apart; and each declared function it
 * calls. Each reach is walked once for each user and level it runs at.
 */
/** A write's event of a table as a walk knows it (Walk `filled`): the table's printed name and the event's kind. */
const eventKey = (table: string, event: WriteEvent["kind"]): string => `${event}\u0000${table}`

/**
 * The places among a transaction's firings a capture's tests tell apart (PlannedHolds `firing`): its first, its
 * second, and its third, which every later one runs alike.
 *
 * @formatConstant the capture's log chaining's three cases (physical/ddl/rules.ts): the slot inserted, the slot found
 *   without a head, the head found
 */
const captureSteps = 3

/**
 * How a walk of a reach decides its guarded branches (PlannedReach `guarded`): none, a rule capture fired by a write
 * of no row, whose deltas hold none; each by whether it may hold of the call (`all`, Walk `may`); or each at the place
 * among the transaction's firings of the capture whose firing walks it, its firing's tests decided by it.
 */
type Guards = "none" | "all" | number

/**
 * How a walk met a relation (Walk `relations`): what its transaction keeps of the relation's indexes, cold and warm
 * (PlannedLock), each way it met the relation joined; and whether a statement inserts, updates or deletes its rows
 * (`written`), which may store a value out of line or delete one and so lock its TOAST relations (PlannedRelation
 * `toast`), where a read, a lock or a foreign key's check of it locks none to the transaction's end (detoast.c
 * toast_fetch_datum closes them as it reads).
 */
interface Met {
	readonly lock: PlannedLock
	readonly written: boolean
}

class Walk {
	readonly entries: {
		readonly [U in PlannedUser]: { readonly top: Set<number>; readonly nested: Set<number> }
	} = {
		login: { top: new Set(), nested: new Set() },
		role: { top: new Set(), nested: new Set() },
		owner: { top: new Set(), nested: new Set() }
	}
	/** Each RAISE reached, by the user and level it runs at: one of them at most runs in a call. */
	readonly raises: {
		readonly [U in PlannedUser]: {
			readonly top: Array<ReadonlyArray<number>>
			readonly nested: Array<ReadonlyArray<number>>
		}
	} = {
		login: { top: [], nested: [] },
		role: { top: [], nested: [] },
		owner: { top: [], nested: [] }
	}
	readonly declared = new Set<string>()
	/**
	 * Each event a write the walk met wrote rows of a table at (`filled`), by `eventKey`: a captured delta of the added
	 * side may hold rows where any did, since a capture nets a removed row into a nettable table's added delta at a
	 * negative count (physical/ddl/rules.ts), one of the removed side only where a delete or an update did; a netted one
	 * (PlannedHolds `standing`) only where an event leaving rows standing on its side did.
	 */
	readonly filled = new Set<string>()
	/** Each foreign key whose row check the walk's writes fire (PlannedTrigger `probes`), by its constraint (`unit`). */
	readonly probes = new Set<string>()
	/** How many rule captures the walk's writes fire (PlannedTrigger `capture`), each firing a write of a captured table. */
	firings = 0
	/**
	 * Each relation a statement the walk met scans, writes or names an arbiter of (PlannedReach `locks`), a trigger it
	 * fired locks (PlannedTrigger `locks`) or the session's fence locks, by its printed name, with how the walk met it
	 * (Met): what the call's transaction locks (`lockedRelations`).
	 */
	readonly relations = new Map<string, Met>()
	/**
	 * Each body the walk runs, by what PostgreSQL compiles or caches it by (its unit): a function's name, a trigger's
	 * (PlannedTrigger `unit`), with what its first run compiles and plans (PlannedBody, `coldPlans`).
	 */
	readonly bodies = new Map<string, PlannedBody>()
	readonly #graph: PlannedGraph
	/** The events that may have written rows as the walk decides the judge's tests (`may`): every one, or those a walk
	 * before filled. */
	readonly #holding: ReadonlySet<string> | "every side"
	/** The captures' firings the call may make as the walk decides their tests (`may`): those of a walk before, or none
	 * known, every place among them possible. */
	readonly #firings: number | "any"
	/** Each reach walked, by its key or, for a call's own statements', itself, with each user and level it ran at. */
	readonly #walked = new Map<PlannedReach | PlannedReachKey, Set<string>>()

	constructor(
		graph: PlannedGraph,
		holding: ReadonlySet<string> | "every side",
		firings: number | "any"
	) {
		this.#graph = graph
		this.#holding = holding
		this.#firings = firings
	}

	/**
	 * Whether `when` may hold of some run of its body in the call (PlannedHolds), three-valued: false where it cannot, a
	 * delta of a side no write of the call fills holding no row, a capture's place among the call's firings none of them
	 * takes; undefined where it may. A capture's body runs once a firing, so its test holds where it holds at some firing
	 * of the call's, the third and every later one alike (PlannedHolds `firing`).
	 */
	may(when: PlannedHolds): boolean | undefined {
		const last = this.#firings === "any" ? captureSteps : Math.min(this.#firings, captureSteps)
		const at = Array.from({ length: Math.max(last, 1) }, (_, k) => this.#mayAt(when, k + 1))
		return at.includes(true) ? true : at.every((h) => h === false) ? false : undefined
	}

	/** Whether a write the walk holds of `table` at one of `events` may have written rows (`may`): false where none did. */
	#wrote(table: string, events: ReadonlyArray<WriteEvent["kind"]>): boolean | undefined {
		const holding = this.#holding
		return holding === "every side" || events.some((e) => holding.has(eventKey(table, e)))
			? undefined
			: false
	}

	/** Whether `when` may hold at the `firing`th firing of a capture (`may`). */
	#mayAt(when: PlannedHolds, firing: number): boolean | undefined {
		switch (when.kind) {
			case "firing":
				return firing >= when.atLeast
			case "rows":
				return this.#wrote(
					when.table,
					when.side === "added" ? ["insert", "update", "delete"] : ["delete", "update"]
				)
			case "written":
				return this.#wrote(when.table, ["insert", "update", "delete"])
			case "standing":
				return this.#wrote(
					when.table,
					when.side === "added" ? ["insert", "update"] : ["delete", "update"]
				)
			case "not": {
				const of = this.#mayAt(when.of, firing)
				return of === undefined ? undefined : !of
			}
			case "and": {
				const of = when.of.map((h) => this.#mayAt(h, firing))
				return of.includes(false) ? false : of.every((h) => h === true) ? true : undefined
			}
			case "or": {
				const of = when.of.map((h) => this.#mayAt(h, firing))
				return of.includes(true) ? true : of.every((h) => h === false) ? false : undefined
			}
		}
	}

	/** The reach of `key` in the graph's table of reaches (PlannedGraph `reaches`), walked as `reach` walks it. */
	keyed(key: PlannedReachKey, user: PlannedUser, top: boolean, guards: Guards): void {
		this.reach(
			defined(this.#graph.reaches[key], `the planned reach ${key} the graph's table holds`),
			user,
			top,
			key,
			guards
		)
	}

	/**
	 * `reach`, its own queries run as `user` at the top level where `top`, everything they reach below it, once for each
	 * user and level, by `by`, its key in the graph, or itself; its guarded branches as `guards` decides them (Guards).
	 */
	reach(
		reach: PlannedReach,
		user: PlannedUser,
		top: boolean,
		by: PlannedReach | PlannedReachKey,
		guards: Guards
	): void {
		const at = `${user} ${String(top)} ${String(guards)}`
		const walked = this.#walked.get(by) ?? new Set<string>()
		if (walked.has(at)) {
			return
		}
		walked.add(at)
		this.#walked.set(by, walked)
		const level = top ? "top" : "nested"
		const entries = this.entries[user][level]
		for (const query of reach.queries) {
			entries.add(query)
		}
		for (const raise of reach.raises) {
			this.raises[user][level].push(raise)
		}
		for (const name of reach.calls) {
			this.call(name, user)
		}
		for (const lock of reach.locks) {
			this.met(lock, false)
		}
		for (const name of reach.reads) {
			const relation = this.#graph.relations[name]
			if (relation !== undefined) {
				this.keyed(relation.read, user, false, "all")
			}
		}
		for (const name of reach.types) {
			const domain = this.#graph.domains[name]
			if (domain !== undefined) {
				this.keyed(domain, user, false, "all")
			}
		}
		for (const write of reach.writes) {
			this.write(write.relation, write.event, user, true)
		}
		for (const branch of guards === "none" ? [] : reach.guarded) {
			const may =
				typeof guards === "number" ? this.#mayAt(branch.when, guards) : this.may(branch.when)
			if (may !== false) {
				this.keyed(branch.reach, user, top, guards)
			}
		}
	}

	/**
	 * `reach`, run as `user` below the top level only where a call is refused, as a RAISE is (`raises`): walked apart,
	 * its queries joined to each RAISE it reaches, each a run that ends there, or alone where it reaches none, by the
	 * user and level each runs at, so a refused call counts the most new ones one of them adds (entriesOf) and a call
	 * that succeeds none; the relations it reads none of the hot path's (`relations`).
	 */
	refusal(reach: PlannedReach, user: PlannedUser): void {
		const refused = new Walk(this.#graph, this.#holding, this.#firings)
		refused.reach(reach, user, false, reach, "all")
		for (const u of plannedUsers) {
			for (const level of ["top", "nested"] as const) {
				const queries = [...refused.entries[u][level]]
				const ends = refused.raises[u][level]
				const runs = ends.length === 0 ? [queries] : ends.map((raise) => [...queries, ...raise])
				for (const run of runs) {
					const distinct = [...new Set(run)]
					if (distinct.length > 0) {
						this.raises[u][level].push(distinct)
					}
				}
			}
		}
		for (const name of refused.declared) {
			this.declared.add(name)
		}
	}

	/** A call of the function `name` by `caller`: none where the installation installs no such function, a builtin's. */
	call(name: string, caller: PlannedUser): void {
		const fn = this.#graph.functions[name]
		if (fn === undefined) {
			return
		}
		switch (fn.kind) {
			case "declared":
				this.declared.add(name)
				return
			case "definer":
				this.bodies.set(`function ${name}`, fn.body)
				return this.keyed(fn.reach, "owner", false, "all")
			case "invoker":
				this.bodies.set(`function ${name}`, fn.body)
				return this.keyed(fn.reach, caller, false, "all")
		}
	}

	/** `lock`'s relation met as `lock` keeps it, `written` where a statement writes its rows (Met), joined to how the walk
	 * met it before. */
	met(lock: PlannedLock, written: boolean): void {
		const before = this.relations.get(lock.relation)
		this.relations.set(
			lock.relation,
			before === undefined
				? { lock, written }
				: { lock: joinLock(before.lock, lock), written: before.written || written }
		)
	}

	/** A write of `relation` at `event` by `writer`: its rows' checks as the writer, its triggers as the owner. The write
	 * keeps none of the relation's indexes itself: an INSERT releases those it opens, and how an UPDATE, a DELETE, a MERGE
	 * or an INSERT's arbiter meets the relation its statement's own locks state (PlannedReach `locks`). */
	write(relation: string, event: WriteEvent, writer: PlannedUser, rows: boolean): void {
		this.met({ relation, cold: noIndexes, warm: noIndexes }, true)
		if (rows) {
			this.filled.add(eventKey(relation, event.kind))
		}
		const planned = this.#graph.relations[relation]
		if (planned === undefined) {
			return
		}
		if (rows && (event.kind === "insert" || event.kind === "update")) {
			this.keyed(planned.row, writer, false, "all")
		}
		for (const trigger of planned.triggers) {
			if (!fires(trigger, event) || !(rows || trigger.capture)) {
				continue
			}
			/** A capture's firing of rows is the next of the transaction's, its place deciding its log chaining. */
			const guards: Guards = !trigger.capture ? "all" : rows ? (this.firings += 1) : "none"
			for (const locked of trigger.locks) {
				this.met(locked, false)
			}
			if (trigger.probes) {
				this.probes.add(trigger.unit)
			}
			this.bodies.set(`trigger ${trigger.unit}`, trigger.body)
			this.keyed(trigger.reach, "owner", trigger.fires === "deferred", guards)
		}
	}
}

/**
 * A call of a write as it ran (`realizedQueries`), by its outcome: one that succeeds, with each event its own
 * statements wrote rows of a table at (`writes`), by the table's printed name as a write names it (PlannedWrite
 * `relation`), its statements' every other write having written no row, so a statement-level trigger of it fires all
 * the same (a rule capture, PlannedTrigger `capture`), every row-level one and every row check none, and the texts its
 * own statements sent (`texts`), each prepared statement's once, the forms its facts selected (`partedTexts`); or one
 * refused, whose rows its rollback leaves no trace of, every write of its statements counted as one that may have
 * written rows and every text its statements can send. What the graph's guards decide, every entry below the top
 * level and every one as the owner, is counted of the realization alone, and its top-level entries as the role are its
 * frame's (`frameEntries`), its own texts' and those the walk reaches there.
 */
export type PlannedRealization =
	| {
			readonly outcome: "succeeds"
			readonly writes: ReadonlyArray<{
				readonly relation: string
				readonly event: "insert" | "update" | "delete"
			}>
			readonly texts: number
	  }
	| { readonly outcome: "refused" }

/** The entries of one call as it ran (`realizedQueries`): its count, of its outcome; or the declared functions it
 * reaches (PlannedQueries `declared`), whose bodies' queries grizzle cannot count. */
export type RealizedEntries =
	| { readonly kind: "counted"; readonly entries: PlannedEntries }
	| Extract<PlannedQueries, { readonly kind: "declared" }>

/** A Db's own statements over its session, as the bound walks them: its session's seal (deploy/ledger/ledger.ts
 * sealQuery), sent once at the session's first lease, its transactions' prologue as an admitted transaction runs it
 * and the refusal only a refused one runs (plannedEntry), and the fence each transaction takes before it (fenceQuery),
 * a LOCK, which plans no query and locks its tables alone. */
export interface PlannedSession {
	readonly seal: SqlStatement
	readonly prologue: { readonly admitted: SqlStatement; readonly refusal: SqlStatement }
	readonly fence: LockTable
}

/**
 * Which of a call's own writes wrote rows as a walk counts them: every one (`every`), as the bound counts a call, and a
 * refused call as it ran; or those of a call that succeeded, each by its event and its table (`eventKey`).
 */
type Wrote = "every" | ReadonlySet<string>

/** A call walked (`walkOf`): its walk, or the declared functions it reaches (PlannedQueries `declared`). */
type Walked =
	| { readonly kind: "walked"; readonly walk: Walk }
	| Extract<PlannedQueries, { readonly kind: "declared" }>

/**
 * The walk of `call` as the session's call `of` makes it (see the header) under the installation's planned queries
 * `graph`, whose Db's own statements are `session`, its own writes having written rows as `wrote` says: the seal's
 * queries, walked from its statement as the login, which sends it, on a session's first call alone; the prologue's
 * and the call's on every call, the seal and the claims' entry each a definer's, the owner's; each declared function
 * it reaches among them (Walk `declared`), whose body the walk never enters.
 */
const walkedOf = (
	graph: PlannedGraph,
	session: PlannedSession,
	call: PlannedCall,
	of: CallOf,
	wrote: Wrote
): Walk => {
	/** The walk of the call under the sides `holding` may hold rows (Walk `may`). */
	const walkUnder = (
		holding: ReadonlySet<string> | "every side",
		firings: number | "any"
	): Walk => {
		const w = new Walk(graph, holding, firings)
		if (of === "first") {
			const sealReach = plannedOf(new ReachOf().statement(session.seal).reach(), noPins)
			w.reach(sealReach, "login", false, sealReach, "all")
		}
		for (const table of session.fence.tables) {
			w.met({ relation: printObjectName(table), cold: noIndexes, warm: noIndexes }, false)
		}
		const prologueReach = plannedOf(
			new ReachOf().statement(session.prologue.admitted).reach(),
			noPins
		)
		w.reach(prologueReach, "role", false, prologueReach, "all")
		w.refusal(plannedOf(new ReachOf().statement(session.prologue.refusal).reach(), noPins), "role")
		/** The call's own statements: each write of them wrote rows where `wrote` says so. */
		const callReach: PlannedReach = { ...plannedOf(call.reach, call.pins), writes: [] }
		w.reach(callReach, "role", false, callReach, "all")
		for (const write of call.reach.writes) {
			w.write(
				write.relation,
				write.event,
				"role",
				wrote === "every" || wrote.has(eventKey(write.relation, write.event.kind))
			)
		}
		return w
	}
	/**
	 * The walk under the sides its own writes fill, its fixed point from every side: each walk under the sides the walk
	 * before filled fills a subset of them, since a guard that may not hold under fewer sides reaches no write it did not
	 * reach under more, so the sides shrink to the call's own, the judge's upkeeps' writes closed over among them.
	 */
	let walk = walkUnder("every side", "any")
	for (;;) {
		const next = walkUnder(walk.filled, walk.firings)
		if (next.filled.size === walk.filled.size && next.firings === walk.firings) {
			walk = next
			break
		}
		walk = next
	}
	return walk
}

/**
 * The walk of `call` (`walkedOf`), or the declared functions it reaches (PlannedQueries `declared`), whose bodies'
 * queries grizzle cannot count.
 */
const walkOf = (
	graph: PlannedGraph,
	session: PlannedSession,
	call: PlannedCall,
	of: CallOf,
	wrote: Wrote
): Walked => {
	const walk = walkedOf(graph, session, call, of, wrote)
	const [first, ...rest] = [...walk.declared].toSorted(compareStrings)
	return first === undefined
		? { kind: "walked", walk }
		: { kind: "declared", functions: [first, ...rest] }
}

/**
 * The entries of `call` walked as `walk`, the session's call `of`, of `outcome`: its frame's (`frameEntries`), its own
 * `texts` as the role at the top level, and every query reached, by user and level, and a refused call's the most new
 * ones one RAISE reached there plans, since the first RAISE a call runs ends it; a call that succeeds runs none.
 */
const entriesOf = (
	walk: Walk,
	call: PlannedCall,
	of: CallOf,
	outcome: Outcome,
	texts: number
): PlannedEntries => {
	const frame = frameEntries(call.frame, of, outcome)
	const reached = (user: PlannedUser, level: "top" | "nested"): number => {
		const met = walk.entries[user][level]
		return (
			met.size +
			(outcome === "refused"
				? walk.raises[user][level].reduce(
						(most, raise) => Math.max(most, raise.filter((q) => !met.has(q)).length),
						0
					)
				: 0)
		)
	}
	const by = {
		login: {
			top: frame.login + reached("login", "top"),
			nested: reached("login", "nested")
		},
		role: {
			top: frame.role + texts + reached("role", "top"),
			nested: reached("role", "nested")
		},
		owner: { top: reached("owner", "top"), nested: reached("owner", "nested") }
	}
	return { queries: plannedUsers.reduce((sum, u) => sum + by[u].top + by[u].nested, 0), by }
}

/**
 * The bound of one call's entries (see the header) under the installation's planned queries `graph`, whose Db's own
 * statements are `session`, the call `call`: a session's first call's and every later call's, each by its outcome,
 * every write of the call's counted as one that wrote rows (`walkOf`, `entriesOf`).
 */
export const plannedQueries = (
	graph: PlannedGraph,
	session: PlannedSession,
	call: PlannedCall
): PlannedQueries => {
	const first = walkOf(graph, session, call, "first", "every")
	if (first.kind === "declared") {
		return first
	}
	const warm = walkOf(graph, session, call, "warm", "every")
	if (warm.kind === "declared") {
		return warm
	}
	const outcomes = (walk: Walk, of: CallOf): PlannedOutcomes => ({
		succeeds: entriesOf(walk, call, of, "succeeds", call.texts),
		refused: entriesOf(walk, call, of, "refused", call.texts)
	})
	return {
		kind: "bounded",
		first: outcomes(first.walk, "first"),
		warm: outcomes(warm.walk, "warm"),
		probes: warm.walk.probes.size
	}
}

/**
 * The entries of one call of a write as it ran (`realization`), its `of` of a session, of its outcome
 * (RealizedEntries): what `plannedQueries` counts of the call, under the writes it made and the texts it sent alone,
 * so the count is exact where the graph decides every branch the call met. `plannedQueries` is its greatest over every
 * realization, the budget. A read writes nothing and sends its one text, so its count as it ran is its bound.
 *
 * Three data-path decisions the realization does not carry, each counted at its greatest: a refused call's, which ends
 * at the RAISE that refuses it, whatever its statements would have reached or sent past it, the refused path no hot
 * path takes, its budget `plannedQueries`'s; a body's test of a query's own answer, a row probe's `IF FOUND` past its
 * violation query, which re-checks a candidate violation only where that query found one, the statement's own answer
 * that a realization would only restate; and a context source's read of the claims document, an InitPlan PostgreSQL
 * evaluates when a row first reaches it (sql/print.ts contextClaims), so its claims reader runs only where the
 * statement's rows reach the context, the rows' own decision.
 */
export const realizedQueries = (
	graph: PlannedGraph,
	session: PlannedSession,
	call: PlannedCall,
	of: CallOf,
	realization: PlannedRealization
): RealizedEntries => {
	const walked = walkOf(
		graph,
		session,
		call,
		of,
		realization.outcome === "succeeds"
			? new Set(realization.writes.map((w) => eventKey(w.relation, w.event)))
			: "every"
	)
	return walked.kind === "declared"
		? walked
		: {
				kind: "counted",
				entries: entriesOf(
					walked.walk,
					call,
					of,
					realization.outcome,
					realization.outcome === "succeeds" ? realization.texts : call.texts
				)
			}
}

/**
 * A relation one call locks (LockedRelations): its printed name; the indexes of it the call's transaction keeps, as one
 * that plans every statement it runs keeps them (`cold`) and as one that runs each statement's cached plan does (`warm`)
 * (physical/planned/graph.ts PlannedLock); how many indexes it stands with (`indexes`), which `all` counts; and how many
 * of its TOAST relations a write of it keeps (`toast`), cold and warm alike (PlannedRelation `toast`).
 */
export interface LockedRelation {
	readonly relation: string
	readonly cold: IndexDemand
	readonly warm: IndexDemand
	readonly indexes: number
	readonly toast: number
}

/** How many indexes `demand` keeps of a relation that stands with `indexes` (IndexDemand). */
export const demandCount = (demand: IndexDemand, indexes: number): number => {
	switch (demand.kind) {
		case "none":
			return 0
		case "some":
			return demand.indexes.length
		case "all":
			return indexes
	}
}

/**
 * The relations a call's own statements and every body grizzle compiles behind them lock and keep to the transaction's
 * end (`lockedRelations`): each relation, by its printed name in code point order (LockedRelation), and how many
 * relations they keep, tables, views, indexes and TOAST relations alike, as a transaction that plans every statement it
 * runs keeps them (`cold`) and as one that runs each statement's cached plan does (`warm`).
 */
export interface CompiledLocks {
	readonly relations: ReadonlyArray<LockedRelation>
	readonly cold: number
	readonly warm: number
}

/**
 * The relations one call's transaction locks and keeps to its end (`lockedRelations`): `counted`, every one, a closed
 * bound (CompiledLocks); or `partial`, where the call reaches the application's declared functions, `functions`, by
 * their printed names, whose bodies grizzle never reads: what grizzle compiles locks `compiled`, and each such body may
 * lock more, a system catalog PUBLIC reads among them (docs/schema.md "Declared functions"), which no count sees.
 */
export type LockedRelations =
	| ({ readonly kind: "counted" } & CompiledLocks)
	| {
			readonly kind: "partial"
			readonly compiled: CompiledLocks
			readonly functions: NonEmptyReadonlyArray<string>
	  }

/** What `relations` lock, counted, cold and warm (CompiledLocks), by relation in code point order. */
const compiledOf = (relations: Iterable<LockedRelation>): CompiledLocks => {
	const sorted = [...relations].toSorted((a, b) => compareStrings(a.relation, b.relation))
	return {
		relations: sorted,
		cold: sorted.reduce((sum, r) => sum + 1 + demandCount(r.cold, r.indexes) + r.toast, 0),
		warm: sorted.reduce((sum, r) => sum + 1 + demandCount(r.warm, r.indexes) + r.toast, 0)
	}
}

/** The locks `compiled` past the declared functions `functions` reached, none of them a closed count (LockedRelations). */
const lockedOf = (compiled: CompiledLocks, functions: ReadonlyArray<string>): LockedRelations => {
	const [first, ...rest] = [...new Set(functions)].toSorted(compareStrings)
	return first === undefined
		? { kind: "counted", ...compiled }
		: { kind: "partial", compiled, functions: [first, ...rest] }
}

/**
 * The relations a call of `call` locks under the installation's planned queries `graph`, whose Db's own statements
 * are `session` (docs/reads-and-writes.md "A call's locked relations are counted"): every relation the walk of a
 * session's later call, the hot path, reaches from the prologue's statement and the call's own, every write of them
 * counted as one that wrote rows, and from each function body, view, policy, row check, trigger and foreign key's check
 * they reach, the judges and upkeeps a commit runs among them, and each table the fence locks, alone (lockcmds.c
 * LockTableCommand opens no index). Each relation a statement names is locked to the transaction's end
 * (AcquireRewriteLocks, AcquireExecutorLocks), each once however many statements lock it, with what each way the walk
 * met it keeps of its indexes (physical/planned/graph.ts PlannedLock), cold and warm apart: cold, as a transaction that
 * plans each statement it runs, a session's first run of each and every run after an invalidation, every index of a
 * relation a statement scans or names an arbiter of; warm, as one that runs each statement's cached plan, the indexes the
 * scans of the plans read as their advice pins them, every index of a scan no advice pins. The other end of each foreign
 * key a write fires (PlannedTrigger `locks`) is counted as its check meets it; and the TOAST table and index of each
 * table a statement writes whose row may pass TOAST_TUPLE_THRESHOLD (PlannedRelation `toast`), which a value stored or
 * deleted out of line keeps (toast_internals.c toast_save_datum, toast_delete_datum), cold and warm alike.
 *
 * A declared function the call reaches is counted past, never into: it runs as the installation's function owner, a
 * role of no privilege on any table, so its body locks none of the installation's relations, but it may read a system
 * catalog PUBLIC reads, which no count sees, so the call's count is `partial`, naming each such function.
 *
 * Each count is the most a call keeps at its COMMIT, as a transaction that writes a value out of line wherever a row may
 * hold one. A statement holds more while it runs: an INSERT or an UPDATE opens every index of its target and releases
 * those it held none of before at its end (execIndexing.c ExecOpenIndices, ExecCloseIndices), and a read of a value
 * stored out of line locks its table's TOAST relations while it reads it alone (detoast.c toast_fetch_datum).
 */
export const lockedRelations = (
	graph: PlannedGraph,
	session: PlannedSession,
	call: PlannedCall
): LockedRelations => {
	const walk = walkedOf(graph, session, call, "warm", "every")
	return lockedOf(compiledLocks(graph, walk), [...walk.declared])
}

/**
 * The relations `walk` reaches, each with the indexes it keeps cold and warm and, where it writes one, its TOAST
 * relations, the fence's tables among them, with the entries of the lock table they hold (CompiledLocks).
 */
const compiledLocks = (graph: PlannedGraph, walk: Walk): CompiledLocks =>
	compiledOf(
		[...walk.relations].map(([relation, met]): LockedRelation => {
			const planned = defined(
				graph.relations[relation],
				`${relation}, a relation the installation holds`
			)
			return {
				relation,
				cold: met.lock.cold,
				warm: met.lock.warm,
				indexes: planned.indexes,
				toast: met.written ? planned.toast : 0
			}
		})
	)

/** What `locked` compiles, and the declared functions it reaches past it (LockedRelations). */
const lockedParts = (
	locked: LockedRelations
): { readonly compiled: CompiledLocks; readonly functions: ReadonlyArray<string> } => {
	switch (locked.kind) {
		case "counted":
			return { compiled: locked, functions: [] }
		case "partial":
			return locked
	}
}

/**
 * The relations a call of either of two calls locks (LockedRelations): each relation either locks, what both keep of
 * it joined, so each count bounds a call of either, past the declared functions either reaches.
 */
export const eitherLocked = (a: LockedRelations, b: LockedRelations): LockedRelations => {
	const left = lockedParts(a)
	const right = lockedParts(b)
	const joined = new Map(left.compiled.relations.map((r) => [r.relation, r] as const))
	for (const r of right.compiled.relations) {
		const before = joined.get(r.relation)
		joined.set(
			r.relation,
			before === undefined
				? r
				: {
						relation: r.relation,
						cold: joinDemand(before.cold, r.cold),
						warm: joinDemand(before.warm, r.warm),
						indexes: r.indexes,
						toast: Math.max(before.toast, r.toast)
					}
		)
	}
	return lockedOf(compiledOf(joined.values()), [...left.functions, ...right.functions])
}

/**
 * What a session's first call of a program makes PostgreSQL compile and plan (`coldPlans`): `plans`, each statement it
 * plans, its frame's queries, its own statements' and read-backs', and every expression of each PL/pgSQL body it runs
 * and every statement of each body PostgreSQL plans without compiling, each once; and `compiles`, the PL/pgSQL bodies
 * it compiles; or the declared functions it reaches (PlannedQueries `declared`), whose bodies grizzle cannot count.
 */
export type ColdPlans =
	| { readonly kind: "counted"; readonly plans: number; readonly compiles: number }
	| Extract<PlannedQueries, { readonly kind: "declared" }>

/** What a body's first run plans: a PL/pgSQL body's every expression, another's every statement (PlannedBody). */
const bodyPlans = (body: PlannedBody): number => {
	switch (body.kind) {
		case "plpgsql":
			return body.expressions
		case "planned":
			return body.plans
	}
}

/**
 * What a session's first call of `call` makes PostgreSQL compile and plan under the installation's planned queries
 * `graph`, whose Db's own statements are `session` (docs/reads-and-writes.md "A call's first plans are counted"): the
 * queries of its frame (FrameStatement `query`: the reap window's read, the seal, the prologue's run), each text its own
 * statements send, and each body the walk of a session's first call runs (Walk `bodies`), every write of the call
 * counted as one that wrote rows: a PL/pgSQL body compiled once (pl_comp.c plpgsql_compile, funccache.c), a trigger's
 * per trigger, each of its expressions planned at its first evaluation (pl_exec.c exec_prepare_plan), and an SQL
 * function's or a foreign key's statements planned once. Every statement is planned once a session: a session plans
 * generically, always (physical/ddl/startup.ts plan_cache_mode).
 *
 * It is the most a first call plans: every branch of every body counts, a guarded one's and a RAISE's options aside,
 * which only a refused call plans; a utility statement (BEGIN, COMMIT, LOCK, SET CONSTRAINTS) plans nothing.
 */
export const coldPlans = (
	graph: PlannedGraph,
	session: PlannedSession,
	call: PlannedCall
): ColdPlans => {
	const walked = walkOf(graph, session, call, "first", "every")
	if (walked.kind === "declared") {
		return walked
	}
	const bodies = [...walked.walk.bodies.values()]
	const frame =
		queriesOf(loginFrame) +
		queriesOf(sessionFrame) +
		queriesOf(preparedLoginFrame) +
		queriesOf(roleFrame) +
		(call.frame.kind === "write" && call.frame.settings && call.frame.stages > 0
			? queriesOf(settingsFrame)
			: 0)
	return {
		kind: "counted",
		plans: frame + call.texts + bodies.reduce((sum, body) => sum + bodyPlans(body), 0),
		compiles: bodies.filter((body) => body.kind === "plpgsql").length
	}
}
