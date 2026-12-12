import { Effect, Option, type Scope } from "effect"

/**
 * Claims on verdict keys between concurrent runs of the machine (runner/cli.ts admittedBy): a claim on a key means a
 * run's search of it holds a worker now. A run claims a property's key once its search first sends a unit to a worker,
 * never while it waits in its run's queue; a run that finds the key claimed by another, before its search or as it
 * begins, waits for its release, then weighs the key again, so two runs never judge one key at once, the second
 * answers from the first's pass, and no run waits on another's queue. A claim is a Linux
 * abstract unix socket named by its key (`\0toolchain-test/<name>`), bound by its claimant: a bind is exclusive in the
 * network namespace, the first wins and every other fails (EADDRINUSE), and the kernel releases the name when its
 * claimant closes it or its process ends however it ends, so a killed run holds nothing and no file is left. A waiter
 * connects to the name and waits for its connection's end, which the claimant's release makes (it closes its server
 * and every connection it accepted); a refused connection is a name no claimant holds. Neither the server nor a
 * waiter's accepted connection keeps the claimant's process alive, so a claimant whose work is done ends, and its end
 * releases every claim it held, whatever waits on them. No file, no poll, no clock.
 */

/** The abstract socket address a claim on `name` binds: a leading NUL, which Linux reads as no path of the file system. */
const addressOf = (name: string): string => `\0toolchain-test/${name}`

/**
 * The claim on `name`, held for the enclosing scope and released when it closes: true once this run's bind of its name
 * took it, false where another process holds it (the bind failed, EADDRINUSE). A bind failing otherwise is a
 * defect: the machine cannot name sockets. A claim interrupted before its bind answered closes its server, so an
 * interrupted claim holds nothing.
 */
export const claimed = (name: string): Effect.Effect<boolean, never, Scope.Scope> =>
	Effect.flatMap(
		Effect.callback<Option.Option<() => void>>((resume) => {
			const net = process.getBuiltinModule("node:net")
			const accepted = new Set<import("node:net").Socket>()
			const server = net.createServer((socket) => {
				socket.unref()
				accepted.add(socket)
				socket.once("close", () => accepted.delete(socket))
				socket.on("error", () => socket.destroy())
			})
			server.unref()
			const release = () => {
				server.close()
				for (const socket of accepted) {
					socket.destroy()
				}
			}
			server.once("error", (error: NodeJS.ErrnoException) => {
				resume(error.code === "EADDRINUSE" ? Effect.succeedNone : Effect.die(error))
			})
			server.listen({ path: addressOf(name) }, () => {
				resume(Effect.succeedSome(release))
			})
			return Effect.sync(release)
		}),
		Option.match({
			onNone: () => Effect.succeed(false),
			onSome: (release) =>
				Effect.as(
					Effect.addFinalizer(() => Effect.sync(release)),
					true
				)
		})
	)

/**
 * Whether a process holds the claim on `name`, read by connecting to it: none where the connection is refused (no
 * claimant holds it); else the wait for its release, which ends when the claimant releases it or ends (the connection
 * ends), however long after this answer.
 */
export const holderOf = (name: string): Effect.Effect<Option.Option<Effect.Effect<void>>> =>
	Effect.callback<Option.Option<Effect.Effect<void>>>((resume) => {
		const socket = process.getBuiltinModule("node:net").connect({ path: addressOf(name) })
		let ended = false
		const waiters: Array<() => void> = []
		const end = () => {
			if (ended) {
				return
			}
			ended = true
			socket.destroy()
			for (const waiter of waiters) {
				waiter()
			}
		}
		socket.once("error", () => {
			end()
			resume(Effect.succeedNone)
		})
		socket.once("connect", () => {
			socket.once("close", end)
			resume(
				Effect.succeedSome(
					Effect.callback<void>((waited) => {
						if (ended) {
							waited(Effect.void)
							return
						}
						waiters.push(() => waited(Effect.void))
						return Effect.sync(() => socket.destroy())
					})
				)
			)
		})
		socket.resume()
		return Effect.sync(() => socket.destroy())
	})
