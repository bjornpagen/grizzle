/**
 * A PostgreSQL wire proxy for the erasure's negative controls: it stands between a client and a server, forwards both
 * directions byte for byte, and reads the server's messages to observe and to fault.
 *
 * It observes each client connection's backend (the BackendKeyData process id) and, in order, every completed command
 * and every error the server sent on it, and when each connection ended. Armed with a fault, it acts on the next
 * CommandComplete "COMMIT" the server sends, on whichever connection: `Lost` drops both sockets before the client sees
 * it (the transaction committed, the client cannot know), `Fatal` sends the client a FATAL ErrorResponse (57P01) in its
 * place and ends the connection. Each fault fires once.
 */
import { connect, createServer, type Server, type Socket } from "node:net"

/** What the proxy saw: a server message of note on a connection, or the connection's end. */
export type Seen =
	| { readonly tag: "Backend"; readonly connection: number; readonly pid: number }
	| { readonly tag: "Complete"; readonly connection: number; readonly command: string }
	| { readonly tag: "Error"; readonly connection: number; readonly code: string }
	| { readonly tag: "Faulted"; readonly connection: number; readonly fault: Fault }
	| { readonly tag: "Ended"; readonly connection: number }

/** A fault at the next COMMIT's completion. */
type Fault = "Lost" | "Fatal"

/** Where the server listens: a Unix socket's directory and port (PostgreSQL's `.s.PGSQL.<port>`), or TCP. */
type Upstream =
	| { readonly tag: "Socket"; readonly dir: string; readonly port: number }
	| { readonly tag: "Tcp"; readonly host: string; readonly port: number }

interface FaultProxy {
	readonly port: number
	readonly seen: ReadonlyArray<Seen>
	readonly arm: (fault: Fault) => void
	readonly close: () => Promise<void>
}

/** An ErrorResponse of severity FATAL, SQLSTATE 57P01, as a server sends one when it ends a session. */
const fatalMessage = (): Buffer => {
	const field = (code: string, value: string): Buffer =>
		Buffer.concat([Buffer.from(code, "latin1"), Buffer.from(value, "utf8"), Buffer.from([0])])
	const body = Buffer.concat([
		field("S", "FATAL"),
		field("V", "FATAL"),
		field("C", "57P01"),
		field("M", "terminating connection due to administrator command (erasure fault proxy)"),
		Buffer.from([0])
	])
	const head = Buffer.alloc(5)
	head.write("E", 0, "latin1")
	head.writeInt32BE(body.length + 4, 1)
	return Buffer.concat([head, body])
}

/** An ErrorResponse's SQLSTATE: its `C` field. */
const codeOf = (body: Buffer): string => {
	let at = 0
	while (at < body.length && body[at] !== 0) {
		const end = body.indexOf(0, at + 1)
		if (body.toString("latin1", at, at + 1) === "C") {
			return body.toString("utf8", at + 1, end)
		}
		at = end + 1
	}
	return ""
}

export const startFaultProxy = (upstream: Upstream): Promise<FaultProxy> => {
	const seen: Array<Seen> = []
	const sockets = new Set<Socket>()
	let armed: Fault | null = null
	let connections = 0
	const server: Server = createServer((client) => {
		const connection = connections++
		const target =
			upstream.tag === "Socket"
				? connect({ path: `${upstream.dir}/.s.PGSQL.${upstream.port}` })
				: connect({ host: upstream.host, port: upstream.port })
		sockets.add(client)
		sockets.add(target)
		let ended = false
		const end = (): void => {
			if (!ended) {
				ended = true
				seen.push({ tag: "Ended", connection })
			}
			client.destroy()
			target.destroy()
		}
		client.on("close", end)
		target.on("close", end)
		client.on("error", end)
		target.on("error", end)
		client.on("data", (chunk) => target.write(chunk))
		let pending = Buffer.alloc(0)
		target.on("data", (chunk) => {
			pending = Buffer.concat([pending, chunk])
			while (pending.length >= 5 && pending.length >= pending.readInt32BE(1) + 1) {
				const length = pending.readInt32BE(1)
				const message = pending.subarray(0, length + 1)
				pending = pending.subarray(length + 1)
				const type = message.toString("latin1", 0, 1)
				const body = message.subarray(5)
				if (type === "K") {
					seen.push({ tag: "Backend", connection, pid: body.readInt32BE(0) })
				} else if (type === "E") {
					seen.push({ tag: "Error", connection, code: codeOf(body) })
				} else if (type === "C") {
					const command = body.toString("utf8", 0, body.indexOf(0))
					if (command === "COMMIT" && armed !== null) {
						const fault = armed
						armed = null
						seen.push({ tag: "Faulted", connection, fault })
						if (fault === "Fatal") {
							client.end(fatalMessage())
							target.destroy()
						} else {
							end()
						}
						return
					}
					seen.push({ tag: "Complete", connection, command })
				}
				client.write(message)
			}
		})
	})
	return new Promise((ready, refused) => {
		server.on("error", refused)
		server.listen(0, "127.0.0.1", () => {
			const address = server.address()
			if (address === null || typeof address === "string") {
				refused(new Error("the fault proxy has no TCP port"))
				return
			}
			ready({
				port: address.port,
				seen,
				arm: (fault) => {
					armed = fault
				},
				close: () =>
					new Promise((closed) => {
						for (const s of sockets) {
							s.destroy()
						}
						server.close(() => closed())
					})
			})
		})
	})
}
