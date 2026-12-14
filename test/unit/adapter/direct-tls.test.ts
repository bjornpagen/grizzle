/**
 * A network connection (types/layer.ts DirectTlsTransport) negotiates TLS directly under grizzle's one TLS policy, signs
 * in by SASL OAUTHBEARER byte for byte when its credential is a bearer token, and a closing pool lets its idle sessions
 * go (packages/grizzle/src/adapter/wire/session.ts, wire/pool.ts).
 *
 * The server is a PostgreSQL of the test's own in memory behind direct TLS (direct-tls.fixtures.ts DirectServer), its
 * TLS profile and its authentication the case's.
 *
 * - Policy: a server that meets the policy connects; one that offers TLS 1.2 alone, the key exchange X25519 alone, a
 *   ciphersuite outside the policy alone, no ALPN protocol or another one is refused with TlsRefused, its fault the
 *   policy's, naming exactly what it lacks, and no startup reaches it but where TLS came up.
 * - Reset: a connection a server on the loopback resets as it connects or at its ClientHello is refused as the
 *   socket's failure, SocketFailed with ECONNRESET, never as TlsRefused, since it failed under TLS and not TLS itself.
 * - Bearer: the password function pg holds on a bearer connection, the one any password request of pg's reads, refuses
 *   with PasswordAsked and never yields the token; a token from the bearer function is sent as the OAUTHBEARER initial
 *   response exactly as RFC 7628 and the
 *   protocol spell it, built apart by the fixture; a refusal is answered with the one dummy byte and surfaces the
 *   server's error as BearerRefused; a server offering SCRAM alone or asking for a cleartext password is refused with
 *   BearerUnoffered and is sent nothing; a token that is no b64token is refused with BearerMalformed and sent nowhere;
 *   no refusal carries the token, in its text or as Effect renders it.
 * - Cancel: a CancelRequest ends `sent` exactly when its write completed, the server reading it, and `unreached` over a
 *   link that fails that write.
 * - Idle: a closing pool is handed to its attach once, as it is made, and its released session closes once idle for its
 *   server's reap window, which pg's Pool then holds as its idle timeout, the server seeing it close; a kept pool is
 *   attached to nothing and keeps its session.
 *
 * Oracle: the TLS policy, RFC 7628 section 3, and the protocol's SASLInitialResponse and SASLResponse, restated in the
 * fixture; the server's own record of what each connection carried and when it closed.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, int, string, characterOf } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Cause,
	Data,
	Effect,
	Exit,
	Option,
	Redacted,
	Result,
	type Scope,
	String as Str
} from "effect"
import pgDriver from "pg"
import {
	type AcquireRefusal,
	BearerMalformed,
	BearerRefused,
	BearerUnoffered,
	PasswordAsked,
	SocketFailed,
	TlsRefused
} from "#adapter/errors/failures.ts"
import type { AttachedPool, PgSocket } from "#adapter/types/driver.ts"
import type { ConnectionCredential, DbConnection } from "#adapter/types/layer.ts"
import { controlTexts } from "#adapter/wire/batch.ts"
import { makePool } from "#adapter/wire/pool.ts"
import { connectSession, destroyWire, type Session, sessionClient } from "#adapter/wire/session.ts"
import { servedSession } from "#compiler/program/session.ts"
import { leaseOf, testLoginSla } from "#test/support/deadline.ts"
import { scriptedSeal } from "#test/support/flight/scripted.ts"
import { policyServer } from "#test/support/memory-tls.ts"
import { parsedConnection } from "#test/support/pg.ts"
import {
	type Authentication,
	b64Alphabet,
	bearerAuthentications,
	DirectServer,
	expectedDummy,
	expectedInitialResponse,
	type ProfileName,
	profileNames,
	profiles,
	refusalStatus,
	type ResetMoment,
	resetMoments,
	resettingServer
} from "#test/unit/adapter/direct-tls.fixtures.ts"
import {
	reapWindowAnswer,
	reapWindowAnswerOf,
	wallClock
} from "#test/unit/adapter/pool.fixtures.ts"

const role = "direct_role"
const database = "direct_db"

/** What a case signs in with: a password the server never asks for, or a bearer token. */
type Credential =
	| { readonly kind: "password" }
	| { readonly kind: "bearer"; readonly token: string }

/** An owner's session over `server`'s transport, signing in with `credential`, for the scope, or its refusal. */
const sessionOver = (
	server: DirectServer,
	credential: Credential
): Effect.Effect<Session, AcquireRefusal, Scope.Scope> => {
	const signedIn: ConnectionCredential =
		credential.kind === "bearer"
			? { kind: "bearer", token: () => Effect.succeed(Redacted.make(credential.token)) }
			: { kind: "password", password: () => Effect.succeed(Redacted.make("unused")) }
	const connection: DbConnection = {
		driver: pgDriver,
		transport: { ...server.transport, credential: signedIn },
		database,
		roleSpace: { kind: "stems" }
	}
	return connectSession({
		...parsedConnection(connection, role),
		controls: controlTexts(servedSession)
	})
}

/** The typed failure an exit ended with, or none. */
const failureOf = <A, E>(exit: Exit.Exit<A, E>): Option.Option<E> => {
	if (Exit.isSuccess(exit)) {
		return Option.none()
	}
	const found = Exit.findError(exit)
	return Result.isSuccess(found) ? Option.some(found.success) : Option.none()
}

type PolicyFeature = "met the policy" | "refused for the policy"

/** A server that meets the TLS policy connects; one that lacks any part of it is refused, naming what it lacks. */
export const aNetworkConnectionMeetsTheTlsPolicyOrIsRefusedNamingWhatTheServerLacks =
	property.exhaust(
		finite((source) => source.draw(element<ProfileName>(profileNames))),
		{
			needs: {},
			situations: ["met the policy", "refused for the policy"] satisfies ReadonlyArray<
				Reached<PolicyFeature>
			>,
			check: (_, c: Case<PolicyFeature>) => (name) =>
				Effect.scoped(
					Effect.gen(function* () {
						const { profile, lacks } = profiles[name]
						const server = new DirectServer(profile, "trust", reapWindowAnswer, "whole")
						const exit = yield* sessionOver(server, { kind: "password" }).pipe(
							Effect.scoped,
							Effect.exit
						)
						yield* server.allClosed
						if (Option.isNone(lacks)) {
							assert.ok(
								Exit.isSuccess(exit),
								`${name}: connects: ${Exit.isFailure(exit) ? Cause.pretty(exit.cause) : ""}`
							)
							c.note("met the policy")
							return
						}
						const failure = failureOf(exit)
						assert.ok(
							Option.isSome(failure) && failure.value instanceof TlsRefused,
							`${name}: refused as TlsRefused: ${Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "it connected"}`
						)
						assert.deepEqual(
							failure.value.fault,
							{ kind: "policy", lacks: lacks.value },
							`${name}: the refusal names what the server lacks`
						)
						c.note("refused for the policy")
					})
				),
			oracle: {
				kind: "specification",
				name: "grizzle's TLS policy, each part of it lacked in turn"
			},
			box: "a server meeting the policy, and one lacking each of TLS 1.3, the key exchange, the ciphersuites and ALPN",
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/wire/session.ts",
					original: '\t["70", "tls13"],',
					replacement: '\t["70", "keyExchangeOrCiphersuite"],',
					why: "A protocol_version alert is read as a want of the key exchange: the TLS 1.2 refusal names the wrong lack."
				},
				{
					file: "packages/grizzle/src/adapter/connection/tls-policy.ts",
					original: '\tecdhCurve: "X25519MLKEM768",',
					replacement: '\tecdhCurve: "X25519MLKEM768:X25519",',
					why: "Classic X25519 is offered beside the hybrid: the X25519 server connects."
				},
				{
					file: "packages/grizzle/src/adapter/wire/session.ts",
					original:
						"\tif (!(secure instanceof TLSSocket) || secure.alpnProtocol !== postgresAlpn) {",
					replacement: "\tif (!(secure instanceof TLSSocket)) {",
					why: "A server that selects no ALPN protocol is accepted: the no-ALPN server connects."
				}
			]
		}
	)

type LossFeature = "reset as it connects" | "reset at its ClientHello"

/**
 * A connection the server resets during its TLS handshake failed under TLS, not TLS itself: it is refused as the
 * socket's failure, SocketFailed with the system error's code ECONNRESET, never as TlsRefused.
 */
export const aConnectionResetDuringItsTlsHandshakeIsRefusedAsTheSocketsFailureNeverAsTls =
	property.exhaust(
		finite((source) => source.draw(element<ResetMoment>(resetMoments))),
		{
			needs: {},
			situations: ["reset as it connects", "reset at its ClientHello"] satisfies ReadonlyArray<
				Reached<LossFeature>
			>,
			check: (_, c: Case<LossFeature>) => (moment) =>
				Effect.scoped(
					Effect.gen(function* () {
						const transport = yield* resettingServer(moment)
						const exit = yield* connectSession({
							...parsedConnection(
								{
									driver: pgDriver,
									transport: {
										...transport,
										credential: {
											kind: "password",
											password: () => Effect.succeed(Redacted.make("unused"))
										}
									},
									database,
									roleSpace: { kind: "stems" }
								},
								role
							),
							controls: controlTexts(servedSession)
						}).pipe(Effect.scoped, Effect.exit)
						const failure = failureOf(exit)
						assert.ok(
							Option.isSome(failure) && failure.value instanceof SocketFailed,
							`${moment}: refused as SocketFailed: ${Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "it connected"}`
						)
						assert.equal(failure.value.code, "ECONNRESET", `${moment}: the socket's reset`)
						c.note(moment === "accepted" ? "reset as it connects" : "reset at its ClientHello")
					})
				),
			oracle: {
				kind: "specification",
				name: "TCP's reset, which the socket reports as the system error ECONNRESET under TLS as without it"
			},
			box: "a server on the loopback resetting each connection as it accepts it, or at its ClientHello",
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/wire/session.ts",
					original: "\t\t\t\t\tif (!handshake.done && tlsRaised(error)) {",
					replacement: "\t\t\t\t\tif (!handshake.done && Predicate.isObject(error)) {",
					why: "A socket's reset under the handshake is read as TLS's: the connection is refused as TlsRefused."
				}
			]
		}
	)

/** What a bearer case is: the server's authentication, and the token the bearer function gives. */
interface BearerCase {
	readonly authentication: Authentication
	readonly token: string
	readonly malformed: boolean
}

/** A mark every drawn token begins with, so a token found in an error's text is the token, never a chance match. */
const tokenMark = "tokMark7Q"

type BearerFeature =
	| "accepted"
	| "refused by the server"
	| "refused a SCRAM-only server"
	| "refused a password request"
	| "withheld a malformed token"

const bearerCaseGen = (source: Parameters<Parameters<typeof finite>[0]>[0]): BearerCase => ({
	authentication: source.draw(element<Authentication>(bearerAuthentications)),
	token: source.draw(string(characterOf(b64Alphabet), { min: 1, max: 48 })),
	malformed: source.draw(int(0, 3)) === 0
})

/** A bearer connection signs in by OAUTHBEARER byte for byte, surfaces a refusal, and falls back to nothing. */
export const aBearerConnectionSendsExactlyTheOauthbearerInitialResponseAndNothingElse =
	property.explore(bearerCaseGen, {
		needs: {},
		situations: [
			"accepted",
			"refused by the server",
			"refused a SCRAM-only server",
			"refused a password request",
			"withheld a malformed token"
		] satisfies ReadonlyArray<Reached<BearerFeature>>,
		check: (_, c: Case<BearerFeature>) => (bearer) =>
			Effect.scoped(
				Effect.gen(function* () {
					const secret = `${tokenMark}${bearer.token}`
					const token = bearer.malformed ? `${secret}\u0001x` : secret
					const server = new DirectServer(
						policyServer,
						bearer.authentication,
						reapWindowAnswer,
						"whole"
					)
					const exit = yield* sessionOver(server, { kind: "bearer", token }).pipe(
						Effect.scoped,
						Effect.exit
					)
					yield* server.allClosed
					const [connection] = server.accepted
					assert.ok(connection !== undefined, "a connection reaches the server")
					const failure = failureOf(exit)
					if (Exit.isFailure(exit)) {
						assert.ok(
							!exit.cause.pipe(Cause.pretty, Str.includes(secret)) &&
								!Str.includes(secret)(String(Option.getOrUndefined(failure))),
							"no refusal carries the token, in its text or its rendering"
						)
					}
					if (bearer.malformed) {
						assert.ok(
							Option.isSome(failure) &&
								(failure.value instanceof BearerMalformed ||
									failure.value instanceof BearerUnoffered),
							`a malformed token is refused: ${Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "it connected"}`
						)
						assert.equal(connection.passwords.length, 0, "a malformed token is sent nowhere")
						c.note("withheld a malformed token")
						return
					}
					switch (bearer.authentication) {
						case "oauth accepts":
							assert.ok(Exit.isSuccess(exit), "a token the server accepts signs in")
							assert.equal(connection.passwords.length, 1, "one initial response")
							assert.deepEqual(
								connection.passwords[0],
								expectedInitialResponse(token),
								"the initial response, byte for byte"
							)
							c.note("accepted")
							return
						case "oauth refuses":
							assert.ok(
								Option.isSome(failure) && failure.value instanceof BearerRefused,
								`a refused token surfaces BearerRefused: ${Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "it connected"}`
							)
							assert.equal(failure.value.status, refusalStatus, "the server's error, as it sent it")
							assert.equal(connection.passwords.length, 2, "the initial response, then the dummy")
							assert.deepEqual(
								connection.passwords[0],
								expectedInitialResponse(token),
								"the initial response, byte for byte"
							)
							assert.deepEqual(connection.passwords[1], expectedDummy, "the one dummy byte")
							c.note("refused by the server")
							return
						case "scram only":
						case "cleartext":
							assert.ok(
								Option.isSome(failure) && failure.value instanceof BearerUnoffered,
								`another mechanism is refused: ${Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "it connected"}`
							)
							assert.equal(connection.passwords.length, 0, "nothing is sent to another mechanism")
							c.note(
								bearer.authentication === "scram only"
									? "refused a SCRAM-only server"
									: "refused a password request"
							)
							return
						case "trust":
							return
					}
				})
			),
		oracle: { kind: "specification", name: "RFC 7628 section 3 and the protocol's SASL messages" },
		budget: { floor: 64, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: '\tArr.join(["n,,", kvsep, "auth=Bearer ", token, kvsep, kvsep], "")',
				replacement: '\tArr.join(["n,,", kvsep, "auth=Bearer ", token, kvsep], "")',
				why: "The initial response ends with one 0x01, not two: it differs from the fixture's bytes."
			},
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: '\t\t\tif (this.#state !== "waiting" || !offered.includes(oauthBearer)) {',
				replacement: '\t\t\tif (this.#state !== "waiting") {',
				why: "A SCRAM-only server is sent the token: a p message reaches it."
			},
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: "\t\t\tthis.connection.stream.write(saslResponse(kvsep), () => undefined)",
				replacement: '\t\t\tthis.connection.stream.write(saslResponse(""), () => undefined)',
				why: "The refusal is answered with no dummy byte: the second p message differs."
			},
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: "\t\t\t\t\t\tthis.#fail(new BearerMalformed())",
				replacement: '\t\t\t\t\t\tthis.#fail(new Error("malformed token " + token))',
				why: "A malformed token's refusal names the token: the token appears in the failure's rendering."
			}
		]
	})

/** Whether the server has seen its `index`th connection close, read fresh at each call. */
const closedAt = (server: DirectServer, index: number): boolean =>
	server.accepted[index]?.closed ?? false

/**
 * A bearer connection asks for its token once, as its client is made and before its connection reaches the server, so
 * a token exchange runs beside the connection and its TLS handshake and the sign-in waits on none begun at sign-in.
 */
export const aBearerConnectionFetchesItsTokenBeforeItsSocketConnects = property.exhaust(
	finite((source) => source.draw(element(["oauth accepts"] as const))),
	{
		needs: {},
		situations: ["fetched before connecting"] satisfies ReadonlyArray<
			Reached<"fetched before connecting">
		>,
		check: (_, c: Case<"fetched before connecting">) => (authentication) =>
			Effect.scoped(
				Effect.gen(function* () {
					const server = new DirectServer(policyServer, authentication, reapWindowAnswer, "whole")
					const reached: Array<number> = []
					const connection: DbConnection = {
						driver: pgDriver,
						transport: {
							...server.transport,
							credential: {
								kind: "bearer",
								token: () => {
									reached.push(server.accepted.length)
									return Effect.succeed(Redacted.make(`${tokenMark}prefetched`))
								}
							}
						},
						database,
						roleSpace: { kind: "stems" }
					}
					const exit = yield* connectSession({
						...parsedConnection(connection, role),
						controls: controlTexts(servedSession)
					}).pipe(Effect.scoped, Effect.exit)
					yield* server.allClosed
					assert.ok(Exit.isSuccess(exit), "the token signs in")
					assert.deepEqual(
						reached,
						[0],
						"the token is asked for once, before the server sees a connection"
					)
					c.note("fetched before connecting")
				})
			),
		oracle: {
			kind: "specification",
			name: "a bearer token fetched before its connection's socket"
		},
		box: "a server accepting the token",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: "\t\t\tconst fetched = fetchedNow(credential)\n",
				replacement:
					"\t\t\tconst fetched = new Promise<void>((resolve) => setImmediate(resolve)).then(credential)\n",
				why: "The token is asked for a turn after its client, once the server accepted the connection."
			}
		]
	}
)

type CancelFeature = "sent over a whole link" | "unreached over a link its write broke"

/**
 * A CancelRequest is sent exactly when its write completes: over a whole link it ends `sent`, the server having read
 * it; over a link that fails the write carrying it, as a reset or a broken pipe does, it ends `unreached`, the server
 * having read none of it, so the round that waits on it takes the request as never reaching the server.
 */
export const aCancelRequestIsSentExactlyWhenItsWriteCompletesSoAWriteTheLinkFailsLeavesItUnreached =
	property.exhaust(
		finite((source) => source.draw(element(["whole", "broken after its handshake"] as const))),
		{
			needs: {},
			situations: [
				"sent over a whole link",
				"unreached over a link its write broke"
			] satisfies ReadonlyArray<Reached<CancelFeature>>,
			check: (_, c: Case<CancelFeature>) => (link) =>
				Effect.gen(function* () {
					const server = new DirectServer(policyServer, "trust", reapWindowAnswer, link)
					const ended = yield* sessionOver(server, { kind: "password" }).pipe(
						Effect.flatMap((session) => session.cancel),
						Effect.scoped
					)
					yield* server.allClosed
					const cancel = server.accepted[1]
					switch (link) {
						case "whole":
							assert.equal(ended, "sent", "a CancelRequest written whole is sent")
							assert.ok(cancel?.cancelled === true, "the server read the request")
							c.note("sent over a whole link")
							return
						case "broken after its handshake":
							assert.equal(ended, "unreached", "a CancelRequest whose write failed is unreached")
							assert.ok(cancel === undefined || !cancel.cancelled, "the server read no request")
							c.note("unreached over a link its write broke")
							return
					}
				}),
			oracle: {
				kind: "specification",
				name: "a CancelRequest sent once its write completed, unreached where its connection or its write failed"
			},
			box: "a whole link and one that fails the CancelRequest's write",
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/wire/session.ts",
					original: "\t\t\t\t\tif (error === undefined || error === null) {\n",
					replacement: "\t\t\t\t\tif (error === undefined || error === null || error !== null) {\n",
					why: "A CancelRequest is marked sent whatever its write meets, so a write the link failed ends it sent."
				}
			]
		}
	)

/** The rejection a client's password function answered with, as it rejected. */
class AskRefused extends Data.TaggedError("AskRefused")<{ readonly rejection: unknown }> {}

/** What a client's password function answers when called as pg calls it, the value read off the client as pg holds it. */
const askedOf = (client: object): Effect.Effect<unknown, AskRefused> =>
	Effect.tryPromise({
		try: () =>
			Promise.resolve().then(() => {
				const ask: unknown = Reflect.get(client, "password")
				if (typeof ask !== "function") {
					return Promise.reject(new Error("pg holds no password function"))
				}
				const answer: unknown = Reflect.apply(ask, client, [])
				return answer
			}),
		catch: (rejection) => new AskRefused({ rejection })
	})

/**
 * A bearer connection's token is its bearer client's alone: the password function pg holds, which pg reads for any
 * password request by any method its handlers bind, refuses with PasswordAsked and never yields the token.
 */
export const aBearerConnectionsPasswordFunctionThatPgHoldsRefusesAndNeverYieldsItsToken =
	property.exhaust(
		finite((source) => source.draw(element(["oauth accepts"] as const))),
		{
			needs: {},
			situations: ["the password pg holds refused"] satisfies ReadonlyArray<
				Reached<"the password pg holds refused">
			>,
			check: (_, c: Case<"the password pg holds refused">) => (authentication) =>
				Effect.gen(function* () {
					const server = new DirectServer(policyServer, authentication, reapWindowAnswer, "whole")
					const token = `${tokenMark}held`
					const connection: DbConnection = {
						driver: pgDriver,
						transport: {
							...server.transport,
							credential: { kind: "bearer", token: () => Effect.succeed(Redacted.make(token)) }
						},
						database,
						roleSpace: { kind: "stems" }
					}
					const context = yield* Effect.context()
					const services = context.pipe(Effect.runPromiseWith)
					const sockets: Array<PgSocket> = []
					const Client = sessionClient(
						{
							...parsedConnection(connection, role),
							controls: controlTexts(servedSession),
							startup: { kind: "owner" }
						},
						{ current: services, own: services },
						new WeakSet(),
						{
							opened: (_client, socket) => {
								sockets.push(socket)
							},
							ready: () => undefined
						}
					)
					const client = new Client()
					const asked = yield* Effect.exit(askedOf(client))
					for (const socket of sockets) {
						destroyWire(client, socket)
					}
					yield* server.allClosed
					assert.ok(
						Exit.isFailure(asked) || asked.value !== token,
						"the password function pg holds never yields the bearer token"
					)
					const failure = failureOf(asked)
					assert.ok(
						Option.isSome(failure) && failure.value.rejection instanceof PasswordAsked,
						"the password function pg holds refuses with PasswordAsked"
					)
					c.note("the password pg holds refused")
				}),
			oracle: {
				kind: "specification",
				name: "a bearer token sent only in its OAUTHBEARER exchange, never held as pg's password"
			},
			box: "a bearer connection's client, as its connection attempt constructs it",
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/wire/session.ts",
					original: '\t\tcase "bearer":\n\t\t\treturn passwordAsked\n',
					replacement:
						'\t\tcase "bearer":\n\t\t\treturn networkPassword(credential.token, role, services)\n',
					why: "pg's password function is the bearer token's, so any password request pg's handlers answer sends the token as a password."
				}
			]
		}
	)

type IdleFeature = "closed when idle" | "kept when idle"

/**
 * The closing pool's idleSessionTimeout, which its session starts with as idle_session_timeout and its server reports
 * back, short enough to wait out: its reap window, since it is shorter than the keepalive's.
 */
const idleSessionTimeoutMs = 20

/** Linux's keepalive defaults, as pg_settings reports them, and `idleSessionTimeoutMs`. */
const shortWindow = reapWindowAnswerOf(["7200", "75", "9", String(idleSessionTimeoutMs)])

/**
 * A closing pool is handed to its attach once, as it is made and before any lease, starts each session with
 * idle_session_timeout at its idleSessionTimeout, emits a release at each release, and closes its idle session once
 * idle for its server's reap window, which it then reports as its idle timeout; a kept pool is attached to nothing,
 * starts its sessions with no idle_session_timeout of its own, and keeps its session past that window.
 */
export const aClosingPoolIsAttachedAndClosesItsIdleSessionsAtItsServersReapWindow =
	property.exhaust(
		finite((source) => source.draw(element(["closing", "kept"] as const))),
		{
			needs: {},
			situations: ["closed when idle", "kept when idle"] satisfies ReadonlyArray<
				Reached<IdleFeature>
			>,
			check: (_, c: Case<IdleFeature>) => (kind) =>
				Effect.scoped(
					Effect.gen(function* () {
						const server = new DirectServer(policyServer, "trust", shortWindow, "whole")
						const attached: Array<AttachedPool> = []
						const releases: Array<number> = []
						const connection = parsedConnection(
							{
								driver: pgDriver,
								transport: {
									...server.transport,
									credential: {
										kind: "password",
										password: () => Effect.succeed(Redacted.make("unused"))
									}
								},
								database,
								roleSpace: { kind: "stems" }
							},
							role
						)
						const bounds =
							kind === "closing"
								? {
										kind: "closing" as const,
										attach: (pool: AttachedPool) => {
											attached.push(pool)
											pool.on("release", () => {
												releases.push(server.accepted.length)
											})
										},
										idleSessionTimeout: idleSessionTimeoutMs
									}
								: { kind: "kept" as const, max: 2 }
						const pool = yield* makePool({
							connection,
							startup: servedSession.startup,
							controls: controlTexts(servedSession),
							bounds,
							seal: scriptedSeal,
							sla: testLoginSla
						})
						assert.equal(server.accepted.length, 0, "nothing connects before a lease")
						yield* Effect.scoped(leaseOf(pool))
						const options = server.accepted[0]?.parameters.get("options") ?? ""
						assert.equal(
							Str.includes("idle_session_timeout")(options),
							kind === "closing",
							`a closing pool's session, alone, starts with an idle_session_timeout: ${options}`
						)
						if (kind === "kept") {
							yield* wallClock(idleSessionTimeoutMs * 4)
							assert.equal(attached.length, 0, "a kept pool is attached to nothing")
							assert.ok(
								server.accepted.length === 1 && !closedAt(server, 0),
								"a kept pool keeps its idle session"
							)
							c.note("kept when idle")
							return
						}
						assert.ok(
							Str.endsWith(` -c idle_session_timeout=${idleSessionTimeoutMs}`)(options),
							`the session starts with idle_session_timeout at the pool's idleSessionTimeout: ${options}`
						)
						const [only, ...more] = attached
						assert.ok(only !== undefined && more.length === 0, "the pool is attached once")
						assert.equal(
							only.options.idleTimeoutMillis,
							idleSessionTimeoutMs,
							"its idle timeout is the server's reap window"
						)
						assert.deepEqual(releases, [1], "the lease's release is emitted once")
						assert.ok(!closedAt(server, 0), "the session is open as it is released")
						const seen = yield* Effect.timeoutOption(server.allClosed, "2 seconds")
						assert.ok(Option.isSome(seen), "the server sees the idle session close")
						c.note("closed when idle")
					})
				),
			oracle: {
				kind: "specification",
				name: "a closing pool's idle close at its server's reap window, and its attach"
			},
			box: "a closing pool and a kept one, over a server whose reap window is its idle_session_timeout",
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/wire/pool.ts",
					original: "\t\t\t\t\t\tnative.options.idleTimeoutMillis = opened.value.window\n",
					replacement: "",
					why: "A closing pool never closes its idle session: pg is never told the server's window."
				},
				{
					file: "packages/grizzle/src/adapter/wire/pool.ts",
					original: `\t\t\treturn \`\${options} -c idle_session_timeout=\${bounds.idleSessionTimeout}\`\n`,
					replacement: "\t\t\treturn options\n",
					why: "A closing pool's sessions start with no idle_session_timeout: its server keeps a frozen instance's session for its keepalive's window, 7,875 s at Linux's defaults, holding a session of the login's limit."
				},
				{
					file: "packages/grizzle/src/adapter/wire/pool.ts",
					original: "\t\t\t\tbounds.attach(native)\n",
					replacement: "",
					why: "The closing pool is attached to nothing: its platform cannot hold the process for its idle sessions."
				}
			]
		}
	)
