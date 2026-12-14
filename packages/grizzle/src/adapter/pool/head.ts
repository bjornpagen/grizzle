/**
 * A layer's head watch: the one session of its login that waits, on the database's own signals, for the ledger's head
 * to decide its image (adapter/public/head.ts waitForHead), shared by every wait of the layer, since every one waits
 * for the same image, its served file's fingerprint.
 *
 * Why its own session, not a pooled one. A pool's lease seals its session first (wire/pool.ts firstRead), and the seal
 * is refused while the installation stands at a layout before its image's (SealBehind), exactly while the wait must
 * run; a LISTEN would stay on a session the pool hands to the next served call, its notifications read by no hook; and
 * a wait would hold a served call's permit for as long as its caller waits. So the watch connects a session of the
 * login outside the pool (wire/session.ts connectListener), under the login's startup, and a watched pool's share of
 * the login's CONNECTION LIMIT leaves one session for it (pool/served.ts sessionBounds): a process holds at most its
 * pool's sessions and this one, whatever its waits.
 *
 * The watch, made when a wait finds none (RcRef) and ended when its last wait leaves: its session LISTENs on the
 * installation's head channel (engine deploy/ledger/ledger.ts headChannel) once, before its first check, then checks
 * the head each time it is woken while a wait stands, by the first wait that joins and by every notification, which
 * every apply transaction that may move the head sends at its COMMIT (adapter/migrate/apply.ts fenceOf). A check is one
 * read-only transaction: the ledger's ACCESS SHARE lock taken in its queue, not NOWAIT, so it meets the head only once
 * every migration transaction holding or awaiting the ledger has ended, its wait bounded by the latest deadline it
 * serves; then the image's admission read alone, the fence's own rule (engine physical/ddl/ledger.ts
 * snapshotAdmission), so its verdict is the fence's:
 *
 * - admitted: AtHead, every wait it serves answered;
 * - the guard's Migrated: PastHead, every wait it serves answered;
 * - the guard's Migrating or Behind, the lock's wait passing its bound (a migration still holds the ledger, whose COMMIT
 *   notifies), or the ledger absent where the image places it (an installation before the image's layout, which the
 *   crossing that places it notifies at its COMMIT): no verdict yet, every wait waits on.
 *
 * No head is missed: the LISTEN comes before the first check, so every head committed after a check notifies the
 * session, which wakes the next check; and a wake while a check runs is kept, so the check after it runs at once. A
 * check answers only the waits that stood when it began, so no wait reads a head older than its own start. No check
 * runs on a clock: the watch waits on nothing but a wake, a notification or a wait's arrival, and each wait on nothing
 * but its verdict or its own deadline, failing StoreBehind past it.
 *
 * What it holds. Its LISTEN holds no lock; between checks it holds nothing; a check holds the ledger's ACCESS SHARE,
 * the lock every Db's entry takes, for its one read-only transaction of three statements, so a migration that asks for
 * the ledger waits at most that transaction, never on a wait.
 */
import { Array as Arr, Data, Deferred, Effect, Option, type Scope } from "effect"
import { type Deadline, passed, remainingOf } from "#adapter/deadline.ts"
import {
	type BatchFailure,
	HeadUnread,
	type InputTooLarge,
	ListenerLost,
	type StatementTooLarge
} from "#adapter/errors/failures.ts"
import {
	fenceReason,
	preparedStatement,
	rowsAlone,
	runTransaction,
	unbounded
} from "#adapter/wire/batch.ts"
import { connectListener, type SessionSpec } from "#adapter/wire/session.ts"
import type { SchemaFingerprint } from "#compiler/plan/common.ts"
import { sqlstates, textParam } from "#compiler/plan/runtime.ts"
import type { ServedHead } from "#compiler/plan/serve.ts"

/** The ledger's head admits the image: a call of it now runs. */
export class AtHead extends Data.TaggedClass("AtHead") {}

/** The ledger's head is past the image: no call of it will run again, and its process fences itself. */
export class PastHead extends Data.TaggedClass("PastHead") {}

/**
 * The wait's deadline passed while the store stood behind the image (a migration to it, or the crossing to its layout,
 * not yet run) or a migration ran: the refusal a caller holding a request for the head answers it with.
 */
export class StoreBehind extends Data.TaggedError("StoreBehind") {}

/**
 * What a wait for the ledger's head answers (adapter/public/head.ts waitForHead): the head admits the image, or is past
 * it.
 */
export type HeadVerdict = AtHead | PastHead

/** What one check of the head found: a verdict, or none yet, every wait it serves waiting on. */
type Checked =
	| { readonly kind: "decided"; readonly verdict: HeadVerdict }
	| { readonly kind: "undecided" }

const undecided: Checked = { kind: "undecided" }

/** A wait standing on the watch: its deadline, and the verdict a check answers it with. */
interface Waiting {
	readonly deadline: Deadline
	readonly verdict: Deferred.Deferred<HeadVerdict, HeadUnread>
}

/** A layer's head watch: how a wait joins it, by its deadline. */
export interface HeadWatch {
	readonly join: (deadline: Deadline) => Effect.Effect<HeadVerdict, HeadUnread | StoreBehind>
}

/** What a watch is made of: its login's session spec, its served file's head texts and the image's fingerprint. */
export interface HeadWatchSpec {
	readonly session: SessionSpec
	readonly head: ServedHead
	readonly fingerprint: SchemaFingerprint
}

/** The positions of a check's statements (watchOf `check`): its bound, the ledger's lock, the admission. */
const lockAt = 1
const admissionAt = 2

/**
 * What a check's failure says (see the header): the lock's wait passing its bound (55P03), or the ledger absent where
 * the image places it (3F000, its schema; 42P01, its table), undecided; the admission's refusal as the fence reads it
 * (wire/batch.ts fenceReason), Migrated decided PastHead and Migrating or Behind undecided; anything else, no verdict.
 */
const checkedOf = (
	failure: BatchFailure | InputTooLarge | StatementTooLarge
): Effect.Effect<Checked, HeadUnread> => {
	if (failure._tag !== "BatchRefused") {
		return Effect.fail(new HeadUnread({ cause: failure }))
	}
	const refused = failure.failure
	switch (failure.index) {
		case lockAt:
			return refused.sqlstate === sqlstates.lockNotAvailable ||
				refused.sqlstate === sqlstates.invalidSchemaName ||
				refused.sqlstate === sqlstates.undefinedTable
				? Effect.succeed(undecided)
				: Effect.fail(new HeadUnread({ cause: refused }))
		case admissionAt:
			return Option.match(fenceReason("guard", refused), {
				onNone: () => Effect.fail(new HeadUnread({ cause: refused })),
				onSome: (reason) =>
					Effect.succeed(
						reason._tag === "Migrated" ? { kind: "decided", verdict: new PastHead() } : undecided
					)
			})
		default:
			return Effect.fail(new HeadUnread({ cause: refused }))
	}
}

/** The latest deadline among `waits`, which a check serving them bounds its lock's wait by. */
const latestOf = (waits: Arr.NonEmptyReadonlyArray<Waiting>): Deadline =>
	Arr.reduce(waits, waits[0].deadline, (latest, w) =>
		w.deadline.at > latest.at ? w.deadline : latest
	)

/**
 * The watch of `spec` (see the header), in the scope, which its RcRef closes once its last wait leaves: its session
 * connected and LISTENing, its loop forked. A failure of its session or of a check answers every standing wait with
 * HeadUnread, and every wait that joins after it; the wait's caller then drops the watch (adapter/public/head.ts).
 */
export const watchOf = (spec: HeadWatchSpec): Effect.Effect<HeadWatch, HeadUnread, Scope.Scope> =>
	Effect.gen(function* () {
		const waits = new Set<Waiting>()
		const state: { wake: Deferred.Deferred<void>; lost: Option.Option<HeadUnread> } = {
			wake: Deferred.makeUnsafe<void>(),
			lost: Option.none()
		}
		/** Wakes the loop: its current wake done, a fresh one in its place for the next. */
		const wake = (): void => {
			const woken = state.wake
			state.wake = Deferred.makeUnsafe<void>()
			Deferred.doneUnsafe(woken, Effect.void)
		}
		/** The watch lost: every standing wait answered with `unread`, and every later one (join). */
		const lose = (unread: HeadUnread): void => {
			if (Option.isNone(state.lost)) {
				state.lost = Option.some(unread)
			}
			for (const w of waits) {
				Deferred.doneUnsafe(w.verdict, Effect.fail(unread))
			}
			waits.clear()
		}
		const session = yield* connectListener(spec.session, {
			notified: wake,
			ended: () => lose(new HeadUnread({ cause: new ListenerLost() }))
		}).pipe(Effect.mapError((cause) => new HeadUnread({ cause })))
		yield* rowsAlone(session, preparedStatement(spec.head.listen, []), unbounded).pipe(
			Effect.mapError((cause) => new HeadUnread({ cause }))
		)
		const admission = preparedStatement(spec.head.admission, [textParam(spec.fingerprint)])
		const lock = preparedStatement(spec.head.lock, [])
		/** One check, its lock's wait bounded by `millis` (see the header). */
		const check = (millis: number): Effect.Effect<Checked, HeadUnread> =>
			runTransaction(
				session,
				[preparedStatement(spec.head.bound, [textParam(String(millis))]), lock, admission],
				{ access: "readOnly", end: "COMMIT" }
			).pipe(
				Effect.as<Checked>({ kind: "decided", verdict: new AtHead() }),
				Effect.catch(checkedOf)
			)
		/** Checks the head for the waits standing as it begins, while any stands, then waits to be woken. */
		const loop: Effect.Effect<void> = Effect.gen(function* () {
			for (;;) {
				const woken = state.wake
				const served = Arr.fromIterable(waits)
				if (Arr.isReadonlyArrayNonEmpty(served)) {
					const left = yield* remainingOf(latestOf(served))
					if (left._tag === "open") {
						const checked = yield* Effect.result(check(left.millis))
						if (checked._tag === "Failure") {
							lose(checked.failure)
							return
						}
						const decided = checked.success
						if (decided.kind === "decided") {
							for (const w of served) {
								Deferred.doneUnsafe(w.verdict, Effect.succeed(decided.verdict))
								waits.delete(w)
							}
						}
					}
				}
				yield* Deferred.await(woken)
			}
		})
		yield* Effect.forkScoped(loop)
		return {
			join: (deadline) =>
				Effect.suspend((): Effect.Effect<HeadVerdict, HeadUnread | StoreBehind> =>
					Option.isSome(state.lost)
						? Effect.fail(state.lost.value)
						: Effect.acquireUseRelease(
								Effect.sync((): Waiting => {
									const waiting: Waiting = {
										deadline,
										verdict: Deferred.makeUnsafe<HeadVerdict, HeadUnread>()
									}
									waits.add(waiting)
									wake()
									return waiting
								}),
								(waiting) =>
									Deferred.await(waiting.verdict).pipe(
										Effect.raceFirst(
											Effect.flatMap(passed(deadline), () => Effect.fail(new StoreBehind()))
										)
									),
								(waiting) => Effect.sync(() => waits.delete(waiting))
							)
				)
		}
	})
