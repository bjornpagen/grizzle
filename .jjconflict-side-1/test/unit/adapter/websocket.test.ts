/**
 * A connection over a WebSocket (types/layer.ts WebSocketTransport) opens the transport's WebSocket to its URL, sends
 * no SSLRequest, carries no password, the server signing in the far end's account, and cancels over a WebSocket of its
 * own (packages/grizzle/src/adapter/wire/session.ts, wire/websocket.ts).
 *
 * The WebSocket is the test's own far end (websocket.fixtures.ts FarWebSocket), dispatching its events after the call
 * that causes them, as a runtime does, in front of a server of the test's own (WebSocketServer) that signs a startup in
 * by the authentication the case names. Over both connect paths, an owner's session (wire/session.ts connectSession)
 * and a lease of a login's pool (wire/pool.ts makePool):
 * - every WebSocket is opened to the transport's URL as the WHATWG parser serializes it, and a connection's first
 *   message is its startup packet, never an SSLRequest, naming the configured role and database;
 * - signed in at once (peer, through the far end), the attempt connects, and the session's CancelRequest is `sent` on
 *   a second WebSocket, whose only bytes are the 16-byte CancelRequest carrying the key the server gave the session;
 * - a server asking for a password, in cleartext, by the salted hash or by SCRAM-SHA-256, is refused with
 *   PasswordAsked, and no PasswordMessage reaches it;
 * - a far end that refuses the WebSocket fails the attempt with WebSocketFailed, its close 1006; one that answers in
 *   text fails it with WebSocketFailed, `textFrame`.
 *
 * Oracle: the transport's specification (no SSLRequest, no password, a CancelRequest on a WebSocket of its own). The box
 * is exhausted: each path, far end and authentication. Features: each path's session cancelled and each refusal.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Cause, Effect, Exit, Option, Result, type Scope } from "effect"
import pgDriver from "pg"
import { PasswordAsked, WebSocketFailed } from "#adapter/errors/failures.ts"
import { controlTexts } from "#adapter/wire/batch.ts"
import { makePool, type LeaseRefusal } from "#adapter/wire/pool.ts"
import { connectSession, type Session } from "#adapter/wire/session.ts"
import { servedSession } from "#compiler/program/session.ts"
import { leaseOf, testLoginSla } from "#test/support/deadline.ts"
import { scriptedSeal } from "#test/support/flight/scripted.ts"
import { parsedConnection } from "#test/support/pg.ts"
import {
	type Accepted,
	type Authentication,
	authentications,
	type FarEnd,
	farEnds,
	startupOf,
	WebSocketServer
} from "#test/unit/adapter/websocket.fixtures.ts"

/** The connect paths: an owner's session outside any pool, and a lease of a login's pool, as a Db's call takes one. */
const paths = ["an owner's session", "a Db's lease"] as const
type Path = (typeof paths)[number]

/** A case's far end, and the authentication of the server behind one that splices. */
type Wire =
	| { readonly farEnd: "splices"; readonly authentication: Authentication }
	| { readonly farEnd: Exclude<FarEnd, "splices"> }

type WebSocketFeature =
	| `${Path} cancelled`
	| `${Path} refused a password request`
	| `${Path} refused by the far end`
	| `${Path} refused a text message`

/** The URL every attempt names, and the URL its WebSockets are opened to: the WHATWG parser's serialization of it. */
const url = "wss://DB.example:8443/splice"
const openedUrl = "wss://db.example:8443/splice"

/** The role and the database every attempt names. */
const role = "socket_role"
const database = "socket_db"

/** A session over `path` through `server`'s far end, for the scope, or the attempt's refusal. */
const attemptOver = (
	server: WebSocketServer,
	path: Path
): Effect.Effect<Session, LeaseRefusal, Scope.Scope> => {
	const connection = parsedConnection(
		{
			driver: pgDriver,
			transport: { kind: "webSocket", url, open: server.open },
			database,
			roleSpace: { kind: "stems" }
		},
		role
	)
	switch (path) {
		case "an owner's session":
			return connectSession({ ...connection, controls: controlTexts(servedSession) })
		case "a Db's lease":
			return Effect.flatMap(
				makePool({
					connection,
					startup: servedSession.startup,
					controls: controlTexts(servedSession),
					bounds: { kind: "kept", max: 1 },
					seal: scriptedSeal,
					sla: testLoginSla
				}),
				(pool) => leaseOf(pool)
			)
	}
}

/** The refusal an attempt failed with, or none where it connected. */
const refusalOf = (exit: Exit.Exit<void, LeaseRefusal>): Option.Option<LeaseRefusal> => {
	if (Exit.isSuccess(exit)) {
		return Option.none()
	}
	const error = Exit.findError(exit)
	return Result.isSuccess(error) ? Option.some(error.success) : Option.none()
}

/**
 * Over a WebSocket a connection sends its startup first, no SSLRequest, carries no password, and cancels over a
 * WebSocket of its own.
 */
export const overAWebSocketAConnectionCarriesNoPasswordAndCancelsOverAWebSocketOfItsOwn =
	property.exhaust(
		finite((source) => {
			const path = source.draw(element(paths))
			const farEnd = source.draw(element(farEnds))
			const wire: Wire =
				farEnd === "splices"
					? { farEnd, authentication: source.draw(element<Authentication>(authentications)) }
					: { farEnd }
			return { path, wire }
		}),
		{
			needs: {},
			situations: [
				"an owner's session cancelled",
				"a Db's lease cancelled",
				"an owner's session refused a password request",
				"a Db's lease refused a password request",
				"an owner's session refused by the far end",
				"a Db's lease refused by the far end",
				"an owner's session refused a text message",
				"a Db's lease refused a text message"
			] satisfies ReadonlyArray<Reached<WebSocketFeature>>,
			check:
				(_, c: Case<WebSocketFeature>) =>
				({ path, wire }) =>
					Effect.scoped(
						Effect.gen(function* () {
							const server = new WebSocketServer(
								wire.farEnd === "splices" ? wire.authentication : "peer",
								wire.farEnd
							)
							const exit = yield* attempt(server, path, wire).pipe(Effect.scoped, Effect.exit)
							const accepted = yield* server.allClosed
							const refusal = refusalOf(exit)
							for (const one of accepted) {
								assert.equal(one.url, openedUrl, `${path}: the WebSocket is opened to the URL`)
							}
							switch (wire.farEnd) {
								case "refuses":
									assert.ok(
										Option.isSome(refusal) &&
											refusal.value instanceof WebSocketFailed &&
											refusal.value.fault.kind === "closed" &&
											refusal.value.fault.code === 1006,
										`${path}: a refused WebSocket fails the attempt with WebSocketFailed, 1006: ${Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "it connected"}`
									)
									c.note(`${path} refused by the far end`)
									return
								case "answers in text":
									assert.ok(
										Option.isSome(refusal) &&
											refusal.value instanceof WebSocketFailed &&
											refusal.value.fault.kind === "textFrame",
										`${path}: a text message fails the attempt with WebSocketFailed, textFrame: ${Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "it connected"}`
									)
									c.note(`${path} refused a text message`)
									return
								case "splices":
									break
							}
							const [opened, ...rest] = accepted
							assert.ok(opened !== undefined, `${path}: a WebSocket reaches the server`)
							const parameters = startupOf(opened)
							assert.equal(parameters.get("user"), role, `${path}: the startup names the role`)
							assert.equal(
								parameters.get("database"),
								database,
								`${path}: the startup names the database`
							)
							for (const later of rest) {
								assert.ok(
									Option.isSome(later.first) && later.first.value.kind === "cancel",
									`${path}: a later WebSocket carries a CancelRequest`
								)
							}
							if (wire.authentication === "peer") {
								assert.ok(
									Exit.isSuccess(exit),
									`${path}: the attempt connects, signed in at once: ${Exit.isFailure(exit) ? Cause.pretty(exit.cause) : ""}`
								)
								c.note(`${path} cancelled`)
								return
							}
							assert.ok(
								Option.isSome(refusal) && refusal.value instanceof PasswordAsked,
								`${path}: a password request fails the attempt with PasswordAsked: ${Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "it connected"}`
							)
							assert.equal(
								opened.passwordMessages,
								0,
								`${path}: no PasswordMessage reaches the server`
							)
							c.note(`${path} refused a password request`)
						})
					),
			oracle: {
				kind: "specification",
				name: "the protocol's startup and CancelRequest over a WebSocket, which carries no password"
			},
			box: "both connect paths, each far end, and each authentication the server behind a splicing one signs in by",
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/wire/session.ts",
					original: "\t\t\treturn { host: transport.url, port: wssPort, ssl: false }",
					replacement: "\t\t\treturn { host: transport.url, port: wssPort, ssl: {} }",
					why: "pg sends an SSLRequest over the WebSocket, which the splice carries to a server's Unix socket that offers no TLS: the first message the server reads is an SSLRequest."
				},
				{
					file: "packages/grizzle/src/adapter/wire/session.ts",
					original: '\t\tcase "unixSocket":\n\t\tcase "webSocket":\n\t\t\treturn passwordAsked',
					replacement:
						'\t\tcase "webSocket":\n\t\t\treturn () => Promise.resolve("a password")\n\t\tcase "unixSocket":\n\t\t\treturn passwordAsked',
					why: "A WebSocket's connection answers a password request: a PasswordMessage reaches the server."
				},
				{
					file: "packages/grizzle/src/adapter/wire/session.ts",
					original: "\t\t\tsend(stream)\n",
					replacement: "\t\t\tstream.write(cancelFrame({ processId: 0, secretKey: 0 }))\n",
					why: "A WebSocket session's cancel writes a CancelRequest of another backend's key where its own belongs: the second WebSocket carries no CancelRequest of the session's key."
				},
				{
					file: "packages/grizzle/src/adapter/wire/websocket.ts",
					original: '\t\tsocket.binaryType = "arraybuffer"\n',
					replacement: "",
					why: "The runtime hands each binary message as a Blob, which carries no bytes the stream reads: every attempt fails."
				},
				{
					file: "packages/grizzle/src/adapter/wire/websocket.ts",
					original: '\t\t\tthis.destroy(new WebSocketFailed({ fault: { kind: "textFrame" } }))',
					replacement: "\t\t\tthis.push(Buffer.from(String(data)))",
					why: "A text message's characters are read as the server's bytes: the attempt fails some other way, never as a text message."
				}
			]
		}
	)

/**
 * The attempt over `path`, and, for a session, its CancelRequest: `sent`, and the server's second connection the
 * CancelRequest alone, carrying the key the server gave the session.
 */
const attempt = (
	server: WebSocketServer,
	path: Path,
	wire: Wire
): Effect.Effect<void, LeaseRefusal, Scope.Scope> =>
	Effect.gen(function* () {
		const session = yield* attemptOver(server, path)
		assert.ok(
			wire.farEnd === "splices" && wire.authentication === "peer",
			`${path}: a session opened though the server asked for a password`
		)
		const end = yield* session.cancel
		assert.equal(end, "sent", `${path}: the CancelRequest is written`)
		assert.equal(server.accepted.length, 2, `${path}: the CancelRequest takes a second WebSocket`)
		const [opened, cancelled] = server.accepted
		assert.ok(opened !== undefined && cancelled !== undefined, `${path}: two WebSockets opened`)
		yield* cancelledBy(cancelled)
		const key = opened.key
		const first = cancelled.first
		assert.ok(Option.isSome(key), `${path}: the server gave the session a key`)
		assert.ok(Option.isSome(first), `${path}: the second WebSocket sent a message`)
		assert.deepEqual(
			first.value,
			{ kind: "cancel", processId: key.value.processId, secretKey: key.value.secretKey, bytes: 16 },
			`${path}: the second WebSocket carries the 16-byte CancelRequest of the session's key alone`
		)
	})

/** Returns once the CancelRequest's WebSocket has closed, the server having read its request. */
const cancelledBy = (cancelled: Accepted): Effect.Effect<void> =>
	Effect.suspend(() =>
		cancelled.closed ? Effect.void : Effect.flatMap(Effect.yieldNow, () => cancelledBy(cancelled))
	)
