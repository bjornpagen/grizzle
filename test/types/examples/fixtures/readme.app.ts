import net from "node:net"
import { Signer } from "@aws-sdk/rds-signer"
import * as gClient from "@bjornpagen/grizzle/client"
import * as gHttp from "@bjornpagen/grizzle/http"
import * as gRuntime from "@bjornpagen/grizzle/runtime"
import { verifyToken } from "@clerk/backend"
import { Config, Effect, Layer, ManagedRuntime, Redacted, Result, Schema, Stream } from "effect"
import pgDriver from "pg"
import type config from "#test/types/examples/fixtures/readme.ts"
import type { Indexer, TrackerApp, UsageApi, Web } from "#test/types/examples/fixtures/readme.ts"

/**
 * The README's application: every ```ts block of README.md that runs in the application, reading a login's served
 * module, is below, in order, with one mechanical substitution: each served module the README imports from
 * migrations/<schema>/served/<login>.ts is bound here, since this directory holds no migrations: the web login's, a
 * login of readme.ts's configuration, as its module states it; each other login's, which no configuration lists, as a declared value of the type its module exports. The logins are
 * readme.ts's, imported as types alone, as the README's application imports them. Typechecked, never executed.
 */
declare const webFile: unknown
declare const webOpenApi: unknown
declare const TrackerServed: gRuntime.ServedLogin<typeof TrackerApp, "transaction">
declare const UsageServed: gRuntime.ServedLogin<typeof UsageApi, "transaction">
declare const IndexerServed: gRuntime.ServedLogin<typeof Indexer, "transaction">
/** The usage login's served login compiled for a moved clock (gCompile.compileServedMoved), whose roles Db.openMoved opens. */
declare const UsageMoved: gRuntime.ServedLogin<typeof UsageApi, "moved">
/** The CA bundle and Clerk's public key ./certs.ts exports (README "3. Configuration"). */
declare const caPem: string
declare const clerkJwtKey: string
/** The signed-in session's current bearer token ./auth.ts exports, read on every call of the browser's client. */
declare const sessionToken: () => Promise<string>
/** The database password a Worker's secret binding holds, which the Worker reads (README "Logins, connecting and RDS IAM"). */

type Equals<A, B> =
	(<X>(x: X) => X extends A ? 1 : 2) extends <X>(x: X) => X extends B ? 1 : 2 ? true : false
type Expect<T extends true> = T

/** The web login's served module, as the module `grizzle generate` wrote states it: the app runs no schema code. */
declare const WebServed: gRuntime.ServedLogin<
	gRuntime.LoginNamed<typeof config, "web">,
	"transaction"
>

// @ts-expect-error -- refusal: a served module serves a login its configuration lists, by its declared name
gRuntime.servedLogin<typeof config, "tracker">(webFile, "tracker")

/** Where the database is reached: verify-full TLS, each layer's transport beside its own credential. */
const network = {
	kind: "directTls",
	host: "db.internal",
	port: 5432,
	open: () => new net.Socket(),
	ca: caPem,
	servername: "db.internal",
	routing: { kind: "direct" }
} as const

const connection = { driver: pgDriver, database: "app", roleSpace: { kind: "stems" } } as const

/** One pool for the web login, built once per process. */
const web = ManagedRuntime.make(
	gRuntime.DbLayer.make({
		...connection,
		transport: {
			...network,
			credential: {
				kind: "password",
				password: () =>
					Config.Redacted("WEB_DB_PASSWORD").pipe(
						Effect.mapError((cause) => new gRuntime.CredentialRefused({ cause }))
					)
			}
		},
		login: WebServed,
		pool: { kind: "kept", instances: 1 },
		verify: (token) =>
			Effect.tryPromise({
				try: () => verifyToken(token, { jwtKey: clerkJwtKey }),
				catch: (cause) => new gRuntime.TokenRefused({ cause })
			})
	})
)

const bearer = (request: Request) =>
	/^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1]

/**
 * A request's SLA, yours: every call of a request ends by it, `unavailable` (`timedOut`) where nothing committed, or
 * `commitUnknown` once a write's COMMIT is sent and its answer has not come. grizzle states no bound of its own.
 */
const requestSla = Result.getOrThrow(gRuntime.Sla.parse("2 seconds"))

/** GET /posts: the caller's organization's published posts. */
export const GET = (request: Request) =>
	web.runPromise(
		Effect.gen(function* () {
			const token = bearer(request)
			if (token === undefined) {
				return new Response(null, { status: 401 })
			}
			const db = yield* gRuntime.Db.open(WebServed.roles.member, { token })
			const posts = yield* db.workload.feed.once()
			return Response.json(posts)
		}).pipe(gRuntime.Deadline.provide(requestSla))
	)

/** Serve every program of `Web` at `POST /web/<role>/<program>` as `text/event-stream`. */
export const handler = gHttp.httpHandler({
	logins: [WebServed],
	heartbeatMs: 15_000,
	sla: requestSla
})

/**
 * Browser-safe typed client built once from `Web`'s type and OpenAPI document alone; each call reads the session's
 * current token.
 */
export const client = Result.getOrThrow(
	gClient.clientOf<typeof Web>(webOpenApi, "web", {
		url: new URL("https://api.example.com"),
		token: Effect.promise(sessionToken).pipe(Effect.map(Redacted.make))
	})
)

/** The caller's token names their organization; every read and write is held to it. */
export const projectTasks = (token: string, project: string) =>
	Effect.gen(function* () {
		const db = yield* gRuntime.Db.open(TrackerServed.roles.teammate, { token })
		return yield* db.workload.openTasks.once({ params: { project }, facts: {} })
	})

export const tokenless =
	// @ts-expect-error -- refused: Db.open of a role that reads the token takes the token
	gRuntime.Db.open(TrackerServed.roles.teammate, {})

export const movedUnderOpen =
	// @ts-expect-error -- refused: a moved file's role is Db.openMoved's, never Db.open's
	gRuntime.Db.open(UsageMoved.roles.analyst, {})

export const productionUnderMoved =
	// @ts-expect-error -- refused: a production file's role is Db.open's, never Db.openMoved's
	gRuntime.Db.openMoved(UsageServed.roles.analyst, {}, Effect.succeed(0n))

export const movedOpened = gRuntime.Db.openMoved(UsageMoved.roles.analyst, {}, Effect.succeed(0n))

/** The web login's Db, as Db.open types it, and what its calls require beside it. */
const webDb = gRuntime.Db.open(WebServed.roles.member, { token: "token" })
type WebCalls = Effect.Success<typeof webDb>["workload"]
type FeedOnce = ReturnType<WebCalls["feed"]["once"]>
type WriteWatch = ReturnType<WebCalls["write"]["watch"]>

/** A call requires its caller's deadline, CallDeadline, which Deadline.provide(sla) discharges: a once, a write's watch. */
export const onceRequiresItsDeadline: [Effect.Services<FeedOnce>] extends [gRuntime.CallDeadline]
	? true
	: false = true
export const watchRequiresItsDeadline: [Stream.Services<WriteWatch>] extends [gRuntime.CallDeadline]
	? true
	: false = true
// @ts-expect-error -- refused: a Db call runs only by its caller's deadline, Deadline.provide(sla)
export const onceRequiresNothing: [Effect.Services<FeedOnce>] extends [never] ? true : false = true

/** The first 50 calls, then the 50 after the last one shown. */
export const calls = (workspace: string) =>
	Effect.gen(function* () {
		const db = yield* gRuntime.Db.open(UsageServed.roles.analyst, {})
		const first = yield* db.workload.callLog.once({
			params: { workspace },
			facts: {},
			window: { anchor: { kind: "start" }, size: 50 }
		})
		const ends = first.ends
		if (ends.kind === "empty" || first.size < 50) {
			return [...first]
		}
		const next = yield* db.workload.callLog.once({
			params: { workspace },
			facts: {},
			window: { anchor: { kind: "after", key: ends.last.key }, size: 50 }
		})
		return [...first, ...next]
	})

/** A post as the client sends it, decoded with Effect Schema. */
const NewPost = Schema.Struct({ slug: Schema.String, title: Schema.String, body: Schema.String })

/**
 * POST /posts: 201 written, 200 already there, 409 refused by a rule, 422 not a post or a slug or title outside its
 * pattern, which PostgreSQL refuses as it binds the post (`paramRejected`).
 */
export const POST = (request: Request) =>
	web.runPromise(
		Effect.gen(function* () {
			const token = bearer(request)
			if (token === undefined) {
				return 401
			}
			const post = yield* Effect.flatMap(
				Effect.promise(() => request.json()),
				Schema.decodeUnknownEffect(NewPost)
			)
			const db = yield* gRuntime.Db.open(WebServed.roles.member, { token })
			const outcome = yield* db.workload.write.once({
				params: {},
				facts: { insert: { MyPost: [{ ...post, status: "draft" }] } }
			})
			return outcome._tag === "accepted" ? 201 : 200
		}).pipe(
			gRuntime.Deadline.provide(requestSla),
			Effect.catchTags({
				refused: () => Effect.succeed(409),
				paramRejected: () => Effect.succeed(422),
				SchemaError: () => Effect.succeed(422)
			}),
			Effect.map((status) => new Response(null, { status }))
		)
	)

/** The indexer signs a fresh RDS IAM token, for the role it signs in as, for every connection it opens. */
export const IndexerLayer = gRuntime.DbLayer.make({
	...connection,
	transport: {
		...network,
		credential: {
			kind: "password",
			password: (role) =>
				Effect.tryPromise({
					try: () =>
						new Signer({
							hostname: "db.internal",
							port: 5432,
							region: "us-east-1",
							username: role
						}).getAuthToken(),
					catch: (cause) => new gRuntime.CredentialUnavailable({ cause })
				}).pipe(Effect.map(Redacted.make))
		}
	},
	login: IndexerServed,
	pool: { kind: "kept", instances: 1 }
})

/** A job on the database's machine signs in over its Unix socket, as the account it runs as. */
export const LocalIndexerLayer = gRuntime.DbLayer.make({
	driver: pgDriver,
	transport: { kind: "unixSocket", directory: "/run/postgresql", port: 5432 },
	database: "app",
	roleSpace: { kind: "stems" },
	login: IndexerServed,
	pool: { kind: "kept", instances: 1 }
})

/** A Worker connects over a WebSocket whose far end admits it and splices it to the server's socket. */
export const EdgeIndexerLayer = gRuntime.DbLayer.make({
	driver: pgDriver,
	transport: { kind: "webSocket", url: "wss://db.example.com/", open: (url) => new WebSocket(url) },
	database: "app",
	roleSpace: { kind: "stems" },
	login: IndexerServed,
	pool: { kind: "kept", instances: 1 }
})

/** "The indexer's layer needs nothing else: its login reads nothing live." */
export type IndexerNeedsNothing = Expect<Equals<Layer.Services<typeof IndexerLayer>, never>>
