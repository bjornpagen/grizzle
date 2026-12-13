import { createServer } from "node:http"
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer"
import { Effect, type Scope } from "effect"
import { HttpServerRequest, HttpServerResponse } from "effect/http"

/** A Web handler, as every host serves one: a request to its response. */
type WebHandler = (request: Request) => Promise<Response>

/**
 * Serves a Web handler on a Node HTTP server (@effect/platform-node) at `port` on 127.0.0.1 (0: a free port the system
 * chooses) until the scope closes; the origin it listens at.
 */
export const listen = (
	handler: WebHandler,
	port: number
): Effect.Effect<string, never, Scope.Scope> =>
	Effect.gen(function* () {
		const server = yield* NodeHttpServer.make(createServer, { port, host: "127.0.0.1" }).pipe(
			Effect.orDie
		)
		yield* server.serve(
			Effect.gen(function* () {
				const request = yield* HttpServerRequest.HttpServerRequest
				const web = yield* HttpServerRequest.toWeb(request).pipe(Effect.orDie)
				const response = yield* Effect.promise(() => handler(web))
				return HttpServerResponse.fromWeb(response)
			})
		)
		const address = server.address
		return address._tag === "UnixPathAddress"
			? yield* Effect.die("unreachable: a TCP server listens at an internet address")
			: `http://127.0.0.1:${String(address.port)}`
	})
