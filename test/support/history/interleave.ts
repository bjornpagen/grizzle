import { Array as Arr, Effect, type Scope } from "effect"
import { checkHistory, type History, type Recorded } from "#test/support/history/check.ts"
import type { GrizzleWriter } from "#test/support/history/families.ts"
import {
	type GrizzleRun,
	type HistoryEnv,
	load,
	read,
	runGrizzle,
	tableOf
} from "#test/support/history/run.ts"
import {
	type HostSchema,
	type HostState,
	lawRelations,
	type HostOp
} from "#test/support/laws/model.ts"
import type { SqlError } from "#test/support/pg.ts"
import { type Actors, openActors } from "#test/support/schedules/actors.ts"
import {
	allowed,
	everyRelation,
	type Exploration,
	type Footprint,
	type Interleaving,
	interleaveStep,
	opStep,
	noSerialOrderJudgment,
	refusedJudgment,
	relationsFootprint,
	type Txn
} from "#test/support/schedules/interleave.ts"
import { beginReadCommittedAction } from "#test/support/schedules/types.ts"
import type { PsqlProcessError, TransactionRolledBack } from "#test/support/substrate/errors.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** The writers of a law exploration: the grizzle writers `g`, `h` and `i`. */
export type { GrizzleWriter }

/**
 * One transaction of an exploration: a grizzle writer's apply of `ops`, served as an application serves its write.
 * `writer` names the writer whose transactions run in order on one connection, its session's actor; `after` is the
 * session of that writer's previous transaction, which must finish first.
 */
export interface LawTxn {
	readonly writer: GrizzleWriter
	readonly ops: ReadonlyArray<HostOp>
	readonly session: string
	readonly after: string | undefined
}

/**
 * The session of a law exploration's blocker: a session of the installation's owner that holds every table of the
 * family IN SHARE MODE and writes nothing (blockerTxn), so a served call issued while it holds waits inside its flight
 * on its first write, holding the borrows its flight took, and a call issued then whose borrow meets one of them waits
 * on that borrow. Without it no two calls overlap: each is one move of the explorer, run to its end before the next.
 */
export const lawBlocker = "blocker"

/**
 * The actors of a law exploration: the grizzle writers `g`, `h` and `i`, whose backend is the one session each Db's pool
 * holds (one operation runs at a time on each), resolved when the environment opened them; and the blocker
 * (lawBlocker), a raw session of the installation's owner opened in the current scope. No direct writer takes part:
 * every write is a served call (laws/support.ts familyWriters).
 */
export const lawActors = (
	env: HistoryEnv
): Effect.Effect<
	Actors<typeof lawBlocker, GrizzleWriter>,
	SqlError | PsqlProcessError,
	Substrate | Scope.Scope
> =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const direct = yield* openActors(s, {
			[lawBlocker]: { kind: "raw", as: env.rig.installed.ambientOwner.credentials }
		})
		return { direct, grizzle: env.rig.actors }
	})

/** The relations `relations` reach through the laws: closed under every law whose participants they meet. */
const reach = (host: HostSchema, relations: ReadonlyArray<string>): Footprint => {
	const out = new Set(relations)
	for (let grew = true; grew;) {
		const joining = Arr.filter(
			Arr.map(host.laws, lawRelations),
			(participants) =>
				Arr.some(participants, (p) => out.has(p)) && Arr.some(participants, (p) => !out.has(p))
		)
		for (const p of joining.flat()) {
			out.add(p)
		}
		grew = joining.length > 0
	}
	return relationsFootprint(out)
}

/**
 * How many moves the explorer's transactions of `txns` make when every one runs to its end (txnsOf, schedules
 * interleave.ts movesOf), read of the transactions alone, so a space draws a race's schedule before any installation
 * names its statements: a grizzle transaction's one apply each, and the blocker's LOCK and COMMIT.
 */
export const lawMovesOf = (txns: ReadonlyArray<LawTxn>): number => txns.length + 2

/**
 * The blocker's transaction (lawBlocker): READ COMMITTED, one LOCK of every table of the family IN SHARE MODE, which
 * every write waits on and no read does, then COMMIT. Its step touches every relation, so it commutes with no move.
 */
const blockerTxn = (env: HistoryEnv): Txn => ({
	kind: "direct",
	begin: beginReadCommittedAction,
	session: lawBlocker,
	steps: [
		interleaveStep(
			`LOCK TABLE ${Arr.join(
				Arr.map(env.host.relations, (r) => tableOf(env, r.name)),
				", "
			)} IN SHARE MODE`,
			everyRelation
		)
	],
	end: "commit",
	after: undefined
})

/** The explorer's transactions of `txns`, and the grizzle runs they record, beside the blocker's (blockerTxn). */
const txnsOf = (
	env: HistoryEnv,
	txns: ReadonlyArray<LawTxn>,
	seen: Map<string, GrizzleRun>
): ReadonlyArray<Txn> => [
	blockerTxn(env),
	...Arr.map(txns, (t): Txn => ({
		session: t.session,
		kind: "grizzle",
		steps: [
			opStep(
				"grizzle db.apply",
				Effect.tap(runGrizzle(env, t.writer, t.ops), (o) =>
					Effect.sync(() => {
						seen.set(t.session, o)
					})
				),
				reach(
					env.host,
					Arr.map(t.ops, (o) => o.relation)
				)
			)
		],
		after: t.after
	}))
]

/**
 * What one transaction of an interleaving adds to its history: its record, or why it departs from what its writer can
 * do.
 */
type Entry =
	| { readonly kind: "recorded"; readonly recorded: Recorded }
	| { readonly kind: "departs"; readonly why: string }

interface Head {
	readonly id: number
	readonly writer: string
	readonly start: number
	readonly end: number
}

const entryOf = (t: LawTxn, head: Head, seen: ReadonlyMap<string, GrizzleRun>): Entry => {
	const run = seen.get(t.session)
	return run === undefined
		? { kind: "departs", why: `${t.session}'s operation recorded no outcome` }
		: {
				kind: "recorded",
				recorded: { ...head, ops: t.ops, outcome: run.outcome, transients: run.transients }
			}
}

/**
 * The history an interleaving of `txns` from `initial` made, read back as the owner, or why a transaction's run departs
 * from what its writer can do.
 */
const historyOf = (
	env: HistoryEnv,
	initial: HostState,
	txns: ReadonlyArray<LawTxn>,
	seen: ReadonlyMap<string, GrizzleRun>,
	i: Interleaving
): Effect.Effect<History | string, SqlError, Substrate> =>
	Effect.gen(function* () {
		const committed = yield* read(env)
		const recorded: Array<Recorded> = []
		for (const t of txns) {
			const result = i.results[t.session]
			const range = i.ranges[t.session]
			if (result === undefined || range === undefined) {
				return `${t.session} never ran`
			}
			const head = { id: recorded.length, writer: t.writer, start: range.start, end: range.end }
			const entry = entryOf(t, head, seen)
			if (entry.kind === "departs") {
				return entry.why
			}
			recorded.push(entry.recorded)
		}
		return { host: env.host, initial, recorded, committed }
	})

/**
 * Interleavings of law-family transactions, judged by the history oracle.
 *
 * A test names transactions as host operations, each on a grizzle writer, whose one step is the served db.apply of
 * their ChangeSet. One writer's transactions run in order on one connection, each starting once the one before it
 * finished. Beside them runs the blocker (lawBlocker), whose LOCK holds every write it meets until its COMMIT: a call
 * issued under it waits inside its flight, so the calls overlap, each one's borrows held while the others' meet them.
 * The explorer runs them in the orders its strategy chooses, from the initial state each time, and each interleaving
 * is a history of the grizzle transactions, the blocker writing nothing and recording none, however it ended (a
 * deadlock's victim among them): its committed state is read back and checked as a generated history's is, so the
 * model of allowed outcomes is the host's, not a table written per test. An interleaving passes when no law is
 * violated, every discarded attempt has a concurrent cause, and serial orders respecting the interleaving's real-time
 * order explain every outcome, refusals and their laws and witnesses included.
 *
 * Each step's footprint is the relations its operations write, closed under the laws that join them: a foreign key
 * reads its other participant, so two steps commute only when no law joins what they touch.
 *
 * The exploration of `txns` from `initial`, each interleaving checked as a history; `observe` sees every history that
 * passed, for its features. The history model reads the committed state itself (read), so the explorer reads no
 * state on the observer.
 */
export const lawExploration = (
	env: HistoryEnv,
	name: string,
	initial: HostState,
	txns: ReadonlyArray<LawTxn>,
	observe: (h: History, i: Interleaving) => void
): Effect.Effect<Exploration<SqlError | TransactionRolledBack>, never, Substrate> =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const provide = <A, E>(effect: Effect.Effect<A, E, Substrate>) =>
			Effect.provideService(effect, Substrate, s)
		/** Each grizzle transaction's outcome in the current interleaving. */
		const seen = new Map<string, GrizzleRun>()
		return {
			name,
			txns: txnsOf(env, txns, seen),
			reset: Effect.andThen(
				Effect.sync(() => {
					seen.clear()
				}),
				provide(load(env, initial))
			),
			state: { _tag: "Unread" },
			model: (i) =>
				Effect.gen(function* () {
					const h = yield* provide(historyOf(env, initial, txns, seen, i))
					if (typeof h === "string") {
						return refusedJudgment(h)
					}
					const verdict = checkHistory(h)
					if (!verdict.ok) {
						return verdict.tag === "NoSerialOrder"
							? noSerialOrderJudgment(verdict.problem)
							: refusedJudgment(verdict.problem)
					}
					observe(h, i)
					return allowed
				})
		}
	})
