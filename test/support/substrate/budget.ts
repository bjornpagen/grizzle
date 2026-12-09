import * as net from "node:net"
import { Array as Arr, Data, Effect, Exit, Option, Record as Rec, Result, Scope } from "effect"
import type { PgSocket } from "#adapter/types/driver.ts"
import type { DirectTlsTransport } from "#adapter/types/layer.ts"
import type { TlsMember } from "#test/support/cluster.ts"
import { connectionsOf, type Holder } from "#test/support/substrate/connections.ts"

/** `holders` by label, each label with the connections its holders hold: what a refusal names. */
const named = (holders: ReadonlyArray<Holder>): string =>
	Arr.join(
		Arr.map(
			Rec.toEntries(Arr.groupBy(holders, (holder) => holder.label)),
			([label, same]) =>
				`${label} ${Arr.reduce(same, 0, (sum, holder) => sum + connectionsOf(holder))}`
		),
		", "
	)

/**
 * A connection asked of a budget whose every permit is drawn: the budget's width, the connections it grants at once,
 * the holder that asked (`asker`) and every holder that held the budget then (`holders`). It is refused at once,
 * before any connection is sent, and never waits, since a test that holds every permit and asks for one more would
 * wait on itself. A test that asks past its budget is a defect of the test, which no test handles, so every opener dies
 * with it: the transport's `open` is synchronous and its throw is the adapter's defect
 * (packages/grizzle/src/adapter/wire/session.ts attemptFor, connectOne, cancelRequest), and the Effect openers die with
 * it alike, so a test reads one refusal however it opened the connection, and what held the budget.
 */
class ConnectionBudgetExhausted extends Data.TaggedError("ConnectionBudgetExhausted")<{
	readonly width: number
	readonly asker: Holder
	readonly holders: ReadonlyArray<Holder>
}> {
	override get message(): string {
		return `${this.asker.label} asked for ${connectionsOf(this.asker)} past the budget of ${this.width}, its holders holding every connection it grants on the cluster at once: ${named(this.holders)}`
	}
}

/**
 * The connections a holder may hold on the cluster at once, a runner worker on its member (test/support/runner.ts
 * WorkerBudgets) or a substrate in a database of its own (substrate.ts isolatedLayer), as permits its holders draw
 * (connections.ts Holder): every connection test support opens on the cluster draws one for its life as it opens, a
 * session of test/support/pg.ts, an adapter session through `transport`, a psql writer and a superuser's client
 * (substrate.ts), each by its label, and what opens its own connections where no budget sees them draws its width at
 * once (`within`). A plain count of the holders it holds, so the adapter's synchronous socket factory draws from the
 * same count as an Effect does; past `width` a draw is refused with ConnectionBudgetExhausted, which names them. It
 * never waits: it admits nothing, it states what the member admits of its holder (connections.ts workerConnections),
 * and a holder past it is a defect.
 */
interface ConnectionBudget {
	/** The permits the budget grants at once. */
	readonly width: number
	/**
	 * The connection `open` opens, in the current scope, drawing one permit for its life as the session `label`: drawn
	 * before `open` runs, so nothing is sent when none is free (ConnectionBudgetExhausted, a defect), given back when the
	 * scope closes, after `open`'s own finalizers, and at once when `open` fails, so a connection refused holds none.
	 */
	readonly opened: <A, E, R>(
		label: string,
		open: Effect.Effect<A, E, R>
	) => Effect.Effect<A, E, Exclude<R, Scope.Scope> | Scope.Scope>
	/**
	 * `width` permits drawn at once for the current scope as the grant `label`, as a budget of exactly them: what a holder
	 * that opens that many connections at most where no budget sees them (a child process, a command line's run, the
	 * sessions a test opens over a Unix socket) draws as it is made. ConnectionBudgetExhausted, a defect, when fewer are
	 * free, and none is drawn.
	 */
	readonly within: (
		label: string,
		width: number
	) => Effect.Effect<ConnectionBudget, never, Scope.Scope>
	/**
	 * `transport` whose every socket draws one permit as the session `label` as `open` makes it, before anything is sent
	 * on it, and gives it back when the socket closes, its TLS upgrade's end included. `open` throws
	 * ConnectionBudgetExhausted when none is free. A CancelRequest's connection holds no backend, but the transport opens
	 * it as it opens a session's, so it draws one for the moment it lives. A Unix socket transport opens no socket of the
	 * caller's, so a session over one draws through `opened` or `within` instead.
	 */
	readonly transport: (transport: DirectTlsTransport, label: string) => DirectTlsTransport
	/** The holders that hold the budget's permits now, each as it drew them: what a refusal names. */
	readonly holders: () => ReadonlyArray<Holder>
	/**
	 * The connections the budget's openers hold open now (HeldConnection): every socket of `transport` that connected and
	 * is not destroyed, by its ports, and every backend `hold` holds.
	 */
	readonly held: () => ReadonlyArray<HeldConnection>
	/**
	 * `pid`, the backend a session opened in the current scope runs on, as the session read it as it opened, held until
	 * the scope closes: what a session opened outside `transport` (a raw session, a psql writer) states of itself.
	 */
	readonly hold: (pid: number) => Effect.Effect<void, never, Scope.Scope>
}

/**
 * A connection test support holds open on the cluster: a socket `transport` opened, connected and has not destroyed,
 * by its own port and the server's, which name its backend's client in pg_stat_activity; or a backend a session read its
 * own pid of and holds (`hold`). What a role's release tells a session still open from one ended and on its way out
 * (kernel/sanitize.ts heldBackends).
 */
export type HeldConnection =
	| { readonly kind: "socket"; readonly local: number; readonly remote: number }
	| { readonly kind: "backend"; readonly pid: number }

/** A budget of `width` permits, none drawn. */
export const connectionBudget = (width: number): ConnectionBudget => {
	/** Every holder that holds the budget's permits now, one entry a draw, its own until it gives them back. */
	const live = new Set<{ readonly holder: Holder }>()
	const holders = (): ReadonlyArray<Holder> => Arr.map([...live], (entry) => entry.holder)
	/**
	 * `holder`'s permits drawn when they are free beside every live holder's (connections.ts connectionsOf, the one
	 * count): its entry, or the refusal that names the holders.
	 */
	const draw = (
		holder: Holder
	): Result.Result<{ readonly holder: Holder }, ConnectionBudgetExhausted> => {
		const drawn = Arr.reduce([...live], 0, (sum, entry) => sum + connectionsOf(entry.holder))
		if (drawn + connectionsOf(holder) > width) {
			return Result.fail(
				new ConnectionBudgetExhausted({ width, asker: holder, holders: holders() })
			)
		}
		const entry = { holder }
		live.add(entry)
		return Result.succeed(entry)
	}
	/**
	 * `holder`'s permits, drawn at once or refused at once, given back when their scope closes. The draw is synchronous,
	 * so its acquisition is interruptible at no cost: only a wait for a permit, which a budget never makes, could be
	 * interrupted, and a defect's wait so ends with whatever bounds its caller, where it held its case until the case's
	 * hang.
	 */
	const permits = (holder: Holder): Effect.Effect<void, never, Scope.Scope> =>
		Effect.asVoid(
			Effect.acquireRelease(
				Effect.interruptible(
					Effect.suspend(() => draw(holder).pipe(Effect.fromResult, Effect.orDie))
				),
				(entry) =>
					Effect.sync(() => {
						live.delete(entry)
					})
			)
		)
	/** Every socket `transport` opened that has not closed, with its ports once it connected. */
	const sockets = new Map<
		PgSocket,
		Option.Option<{ readonly local: number; readonly remote: number }>
	>()
	/** The backends `hold` holds, one entry each, its own until its scope closes. */
	const backends = new Set<{ readonly pid: number }>()
	return {
		width,
		opened: (label, open) =>
			Effect.gen(function* () {
				const scope = yield* Effect.scope
				const own = yield* Scope.fork(scope)
				yield* Scope.provide(permits({ kind: "session", label }), own)
				return yield* open.pipe(
					Scope.provide(own),
					Effect.onError((cause) => Scope.close(own, Exit.failCause(cause)))
				)
			}),
		within: (label, inner) =>
			Effect.as(permits({ kind: "granted", label, width: inner }), connectionBudget(inner)),
		transport: (transport, label) => ({
			...transport,
			open: () => {
				const entry = Result.getOrThrow(draw({ kind: "session", label }))
				const socket = transport.open()
				sockets.set(socket, Option.none())
				if (socket instanceof net.Socket) {
					socket.once("connect", () => {
						const { localPort, remotePort } = socket
						if (sockets.has(socket) && localPort !== undefined && remotePort !== undefined) {
							sockets.set(socket, Option.some({ local: localPort, remote: remotePort }))
						}
					})
				}
				socket.once("close", () => {
					live.delete(entry)
					sockets.delete(socket)
				})
				return socket
			}
		}),
		holders,
		held: () => [
			...Arr.flatMap([...sockets], ([socket, ports]) =>
				socket.destroyed
					? []
					: Option.match(ports, {
							onNone: () => [],
							onSome: (p): ReadonlyArray<HeldConnection> => [{ kind: "socket", ...p }]
						})
			),
			...Arr.map([...backends], (b): HeldConnection => ({ kind: "backend", pid: b.pid }))
		],
		hold: (pid) =>
			Effect.asVoid(
				Effect.acquireRelease(
					Effect.sync(() => {
						const entry = { pid }
						backends.add(entry)
						return entry
					}),
					(entry) =>
						Effect.sync(() => {
							backends.delete(entry)
						})
				)
			)
	}
}

/**
 * The initialised cluster with the budget every connection opened on it draws from: a worker's on its member
 * (test/support/runner.ts WorkerBudgets), a substrate's in a database of its own (substrate.ts isolatedLayer), a
 * child's in the place its case lent it, or the sweep's outside them (shared.ts sweep). Every opener of test support
 * takes one, so no connection is opened outside a budget.
 */
export type BudgetedCluster = TlsMember & Readonly<{ budget: ConnectionBudget }>

/** `cluster` with `budget`. */
export const budgeted = (cluster: TlsMember, budget: ConnectionBudget): BudgetedCluster => ({
	...cluster,
	budget
})
