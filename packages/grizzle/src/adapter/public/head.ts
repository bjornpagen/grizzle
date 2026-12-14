import { Effect, RcRef } from "effect"
import { type CallDeadline, callDeadline } from "#adapter/deadline.ts"
import type { OpenError } from "#adapter/errors/execution.ts"
import { HeadUnwatched, type HeadUnread } from "#adapter/errors/failures.ts"
import type { HeadVerdict, StoreBehind } from "#adapter/pool/head.ts"
import { readServedRole, servedSessions } from "#adapter/pool/served.ts"
import type { DbLayerService, ServedRole } from "#adapter/types/layer.ts"
import type { AnyRole } from "#compiler/plan/common.ts"

export { AtHead, type HeadVerdict, PastHead, StoreBehind } from "#adapter/pool/head.ts"
export { HeadUnread, HeadUnwatched, type HeadReadFailure } from "#adapter/errors/failures.ts"

/**
 * waitForHead(role): waits until the ledger's head decides the image of `role`'s layer, its served file's snapshot, by
 * the call's deadline (CallDeadline, discharged as every call's by Deadline.provide), and answers once (HeadVerdict):
 *
 * - AtHead: the head admits the image, so a call of it now runs, the one its fence refused Behind or Migrating among them;
 * - PastHead: the head is past the image (the fence's Migrated), so no call of it runs again;
 *
 * or fails StoreBehind where the deadline passed while the head stood behind the image (Behind: a migration to it, or
 * the crossing to its layout, not yet run) or a migration ran (Migrating): the deadline is the caller's hold budget,
 * the most a request it holds across a deploy may wait.
 *
 * It waits on the database's own signals, never a clock (adapter/pool/head.ts): the layer's one head watch, shared by
 * every wait of the layer, LISTENs on the installation's head channel, which every migration transaction notifies at
 * its COMMIT, and checks the head by the fence's own rule behind the ledger's lock taken in its queue, holding nothing
 * between checks, its session open only while a wait of the layer stands. Only a layer of a watched pool (types/layer.ts WatchedPool), its session the one the
 * pool's share of the login's CONNECTION LIMIT leaves it (adapter/pool/served.ts sessionBounds), holds one; a kept or a
 * closing pool's layer answers HeadUnwatched. A watch whose session failed, or that the login's CONNECTION LIMIT
 * refused,
 * answers HeadUnread, and is dropped, so the next wait makes another. A role outside the layers provided is OpenError,
 * as Db.open's is. Served calls never wait: they refuse at once, typed (StaleSnapshot); this is the one wait, which a
 * caller that holds requests across a deploy runs before it sends a refused call once more.
 */
export const waitForHead = <R extends AnyRole, P>(
	role: ServedRole<R, P, "transaction">
): Effect.Effect<
	HeadVerdict,
	StoreBehind | HeadUnread | HeadUnwatched | OpenError,
	DbLayerService<R, "transaction"> | CallDeadline
> =>
	Effect.gen(function* () {
		const address = yield* Effect.fromResult(readServedRole<R, "transaction">(role, "transaction"))
		const held = yield* servedSessions(address)
		const deadline = yield* callDeadline
		const head = held.sessions.head
		switch (head.kind) {
			case "unwatched":
				return yield* new HeadUnwatched()
			case "watched":
				return yield* RcRef.get(head.watch).pipe(
					Effect.flatMap((watch) => watch.join(deadline)),
					Effect.scoped,
					Effect.tapError(() => RcRef.invalidate(head.watch))
				)
		}
	})
