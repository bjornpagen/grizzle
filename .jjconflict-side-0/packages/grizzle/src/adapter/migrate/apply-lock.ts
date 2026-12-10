import { Array as Arr, Effect, Result, type Scope } from "effect"
import {
	ApplyBusy,
	LocksUnread,
	LockUnread,
	type MigrateError,
	stopped
} from "#adapter/migrate/errors.ts"
import { apartRow, type MigrationSession } from "#adapter/migrate/session.ts"
import {
	type ApartAnswer,
	type BatchStatement,
	oneShotStatement,
	sentAnswer
} from "#adapter/wire/batch.ts"
import { booleanCell, type CatalogQuery } from "#adapter/wire/statement.ts"
import type { EmittedText } from "#compiler/plan/common.ts"
import { C, emitCatalog } from "#compiler/plan/migrate.ts"

/**
 * A schema's apply lock, the one door every command that changes an installation passes through: `grizzle migrate`'s
 * survey, which holds it for the whole apply, and `grizzle uninstall`'s first step, so neither interleaves with another.
 * A session-level advisory lock keyed by the schema, its key derived on the host from the schema's name (sql/catalog.ts
 * AdvisoryLock), taken with pg_try_advisory_lock, so a second command is refused rather than waiting (ApplyBusy): a
 * waiting statement's snapshot would hold up the first one's CREATE INDEX CONCURRENTLY while the first holds the lock
 * the second waits on.
 *
 * lockedStep sends the take of every lock first and the step's reads after it, in one flight, so the reads are made
 * under the locks the step takes; it registers the release of each lock it took as soon as the flight has answered,
 * without a moment for an interruption between, so a lock taken is released when the scope ends, in one step; an
 * interruption of the flight itself cancels it, and its session, retired, releases whatever it holds when it closes. A
 * failure of the flight is its own (LocksUnread). lockHeld judges each lock where its command judges it.
 */

/**
 * The key of `schema`'s apply lock (sql/catalog.ts AdvisoryLock), as every statement that takes or releases it prints
 * it.
 */
export const applyLockKey = (schema: string): C.CatalogExpr =>
	C.literal(C.advisoryKey({ kind: "apply", schema }), "bigint")

/**
 * A schema's apply lock: the statement that tries to take it, answering whether it did, and the statement that releases
 * it, each with the lock's key as a literal (applyLockKey), so neither takes a parameter.
 */
interface ApplyLock {
	readonly take: CatalogQuery<boolean>
	readonly release: EmittedText
}

/** The apply lock of `schema`. */
const applyLock = (schema: string): ApplyLock => {
	const key = applyLockKey(schema)
	return {
		take: {
			sql: emitCatalog(C.query([C.asText(C.catalogCall("pg_try_advisory_lock", [key]))], [], [])),
			what: "a Boolean",
			row: (cells) => booleanCell(cells, 0)
		},
		release: emitCatalog(C.query([C.asText(C.catalogCall("pg_advisory_unlock", [key]))], [], []))
	}
}

/** A schema's apply lock as a locked step tried it: the schema, its take, and the take's answer. */
export interface TriedLock {
	readonly schema: string
	readonly take: CatalogQuery<boolean>
	readonly answer: ApartAnswer
}

/** Whether a step took the lock it tried: exactly when its take answered true. */
const taken = (take: CatalogQuery<boolean>, answer: ApartAnswer): boolean => {
	const read = apartRow(take, answer)
	return Result.isSuccess(read) && read.success
}

/** A locked step's answers: each schema's lock as tried, in the order given, and the answers of its reads, in order. */
export interface LockedStep {
	readonly locks: ReadonlyArray<TriedLock>
	readonly answers: ReadonlyArray<ApartAnswer>
}

/**
 * The step that tries the apply lock of each of `schemas`, then sends `reads`, in one flight apart (see the header):
 * each lock taken released when the scope ends, the flight's failure LocksUnread. Each lock is judged by lockHeld.
 */
export const lockedStep = Effect.fn("lockedStep")(function* (
	session: MigrationSession,
	schemas: ReadonlyArray<string>,
	reads: Arr.NonEmptyReadonlyArray<BatchStatement>
): Effect.fn.Return<LockedStep, MigrateError<LocksUnread>, Scope.Scope> {
	const locks = Arr.map(schemas, (schema) => ({ schema, lock: applyLock(schema) }))
	const sent = yield* Effect.mapError(
		Effect.uninterruptibleMask((restore) =>
			Effect.tap(
				restore(
					session.apart(
						Arr.prependAll(
							reads,
							Arr.map(locks, (l) => oneShotStatement(l.lock.take.sql, []))
						)
					)
				),
				(answers) => {
					const release = Arr.flatMap(locks, (l, i) =>
						taken(l.lock.take, sentAnswer(answers, i)) ? [oneShotStatement(l.lock.release, [])] : []
					)
					return Arr.isReadonlyArrayNonEmpty(release)
						? Effect.addFinalizer(() => Effect.ignore(session.apart(release)))
						: Effect.void
				}
			)
		),
		(failure) => stopped(new LocksUnread({ schemas, failure }))
	)
	return {
		locks: Arr.map(locks, (l, i) => ({
			schema: l.schema,
			take: l.lock.take,
			answer: sentAnswer(sent, i)
		})),
		answers: Arr.drop(sent, locks.length)
	}
})

/**
 * That the step holds the lock `tried`: refused where its take did not answer (LockUnread), or where another session
 * holds it (ApplyBusy), before anything of the command changes.
 */
export const lockHeld = (
	tried: TriedLock
): Result.Result<void, MigrateError<LockUnread | ApplyBusy>> =>
	apartRow(tried.take, tried.answer).pipe(
		Result.mapError((failure) => stopped(new LockUnread({ schema: tried.schema, failure }))),
		Result.flatMap((held) =>
			held ? Result.void : new ApplyBusy({ schema: tried.schema }).pipe(stopped, Result.fail)
		)
	)
