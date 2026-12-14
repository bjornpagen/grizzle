# grizzle

A relational compiler and Effect runtime for PostgreSQL 19. Compile TypeScript schemas, invariants, roles, and
workloads into reviewed SQL migrations, proven plans, lock-ordered `READ COMMITTED` writes, live streams, HTTP APIs,
and typed clients.

```mermaid
flowchart LR
    DSL["TypeScript DSL (Schemas, Rules, Roles, Workloads)"] --> Gen["grizzle generate"]
    Gen --> SQL["Reviewed SQL Migrations + snapshot.json"]
    Gen --> Served["served/login.ts + login.json"]
    Gen --> OAS["openapi/login.json (OpenAPI 3.2)"]
    SQL --> PG["PostgreSQL 19 + pg_plan_advice"]
    Served --> Runtime["DbLayer / Db.open / LiveSource"]
    Served --> Http["httpHandler (SSE)"]
    Http --> Client["clientOf (Browser / Fetch)"]
    OAS --> Client
    OAS --> CliGen["cli-generator (Standalone Effect CLI)"]
```

- **Rules live in PostgreSQL.** Keys, references, temporal no-overlap and coverage constraints, regex domains, tagged
  variants, maintained counts and folds, and derived tables compile to native PostgreSQL 19 constraints and objects, so
  your app, background jobs, and direct SQL sessions all meet the same laws.
- **Workloads are compiled and proven ahead of time.** `grizzle generate` checks every query and write against the
  schema, derives the minimal index set they need (you never write `CREATE INDEX`), proves every statement's execution
  plan and enforces it with `pg_plan_advice`, and proves lock-ordered `READ COMMITTED` isolation over declared units.
- **Full-stack serving from one declaration.** From the same compiled artifacts, run programs in process via `Db.open`,
  stream live reactive changes over PostgreSQL logical replication (`watch`), mount a fetch-standard SSE server
  (`httpHandler`), call it with a browser-safe typed client (`clientOf`), or generate a standalone Effect CLI from the
  emitted OpenAPI 3.2 document.

## Quick start

A multi-tenant blog where each organization's members read their organization's posts and write their own. Every `ts`
block in this README is typechecked and compiled by grizzle's test suite, and every `sql` block is verbatim output from
`grizzle generate`.

### 1. The schema

In `src/schema.ts`:

```ts
import * as g from "@bjornpagen/grizzle"

/** Each field's type is a set of values, and PostgreSQL holds every row to it. */
const UserId = g.str.regex("^user_[0-9A-Za-z]{1,32}$")
const OrgId = g.str.regex("^org_[0-9A-Za-z]{1,32}$")
const Slug = g.str.regex("^[a-z0-9-]{1,64}$")
const Title = g.str.regex("^.{1,200}$", "su")
const Body = g.str.regex("^.*$", "su")

export const Status = g.closed.ordered("Status", ["draft", "published"])

/** A post, keyed by its organization and its slug: no surrogate id. */
export const Post = g.relation(
	"Post",
	{ org: OrgId, slug: Slug, author: UserId, title: Title, body: Body, status: g.closedId(Status) },
	["org", "slug"]
)

export const Blog = g.schema("Blog", [Status, Post], [])
```

`g.str.regex` compiles each pattern into a PostgreSQL domain checked on every write, but a pattern every text matches,
such as `Body`'s, states no rule, and its column is plain text. `g.closed.ordered` defines a fixed,
ordered roster of handles (`"draft" | "published"`). `Post` is keyed naturally by `["org", "slug"]` — grizzle never
mints surrogate IDs.

### 2. Roles, contexts and programs

```ts
/** Who is calling: the verified claims of their session token (Clerk's, here). */
export const Session = g.context.claims("Session", { sub: UserId })
export const Org = g.context.claim("Org", "o", { id: OrgId })

/** A member reads their organization's posts... */
const orgPosts = g.query(Blog).rule((r) => {
	const { org, slug, author, title, body, status } = g.v(Post, "post")
	return r
		.match(Post, { org, slug, author, title, body, status })
		.match(Org, { id: org })
		.find({ slug, author, title, body, status })
})

/** ...and writes posts as themselves, in their organization. */
const myPosts = g.query(Blog).rule((r) => {
	const { org, slug, author, title, body, status } = g.v(Post, "post")
	return r
		.match(Post, { org, slug, author, title, body, status })
		.match(Org, { id: org })
		.match(Session, { sub: author })
		.find({ slug, title, body, status })
})

export const Member = g.role(
	Blog,
	"member",
	{ Post: orgPosts, MyPost: myPosts },
	{ writes: { MyPost: "insert" }, contexts: [Session, Org], scope: {} }
)
```

`g.context` declares verified token claims (`Session` from top-level `sub`, `Org` from nested `o.id`). `Member` reads
`Post` through a security-barrier view filtered to its org and writes through `MyPost`, where `org` and `author` are
bound by the token.

Now declare the programs the app serves and bind them to a login:

```ts
const { Post: OrgPost, MyPost } = Member.relations

export const feed = g.query(Member).rule((r) => {
	const { slug, author, title } = g.v(OrgPost, "post")
	return r
		.match(OrgPost, { slug, author, title, status: "published" })
		.find({ slug, author, title })
})

/** A new post: the caller's organization and user id fill `org` and `author`. */
export const write = g.ChangeSet.empty(Member).insert(MyPost, [])

/** The web app's login: the roles it opens and every program it runs. */
export const Web = g.login(Blog, "web", [Member], {
	connections: 20,
	sla: { millis: 2_000 },
	workload: [g.workload(Member, { feed: g.answered(feed), write })]
})
```

A login states the most sessions PostgreSQL admits of it at once, `connections`, and the most any one call of it may
take, `sla`, in milliseconds, which its role stores as its transaction timeouts, so PostgreSQL ends a transaction of
the login that outlives it, and releases its locks, even when its client is gone
([Login SLAs](docs/operations.md#login-slas)).

`g.answered` marks `feed` as request-response only (never live-watched), so a login whose reads are all answered needs
no `LiveSource`; omit `g.answered` to make a read live-watchable over logical replication. Writing through a read-only
entry is a type error:

```ts
// @ts-expect-error -- refusal: a ChangeSet writes only the ordinary relations of its schema and the world relations its role writes
g.ChangeSet.empty(Member).insert(OrgPost, [])
```

### 3. Configuration

In `grizzle.config.ts`, beside `package.json`:

```ts
import net from "node:net"
import * as g from "@bjornpagen/grizzle"
import { Config, Effect } from "effect"
import pgDriver from "pg"
import { caPem } from "./certs.ts"

export default g.defineConfig({
	/** The installation, under its key, and the module of its schema and logins, imported only by a command that compiles them. */
	installations: { blog: () => import("./src/installations.ts") },
	migrations: "migrations",
	rolePrefixBytes: 0,
	/** The database loads pg_plan_advice: every statement is planned as grizzle proved it. */
	planAdvice: "pinned",
	/** Where `grizzle migrate` connects, as the role that owns the schema. */
	connection: Effect.sync(() => ({
		driver: pgDriver,
		transport: {
			kind: "directTls",
			host: "db.internal",
			port: 5432,
			open: () => new net.Socket(),
			ca: caPem,
			servername: "db.internal",
			routing: { kind: "direct" },
			credential: {
				kind: "password",
				password: () =>
					Config.Redacted("MIGRATION_PASSWORD").pipe(
						Effect.mapError((cause) => new g.CredentialRefused({ cause }))
					)
			}
		},
		database: "app",
		roleSpace: { kind: "stems" },
		role: "app_owner",
		/** How each login signs in, which `grizzle migrate` sets: here, by a password of its own. */
		signIn: (role) =>
			Config.Redacted(`PASSWORD_${role}`).pipe(
				Effect.mapBoth({
					onSuccess: (password): g.SignIn => ({ kind: "password", password }),
					onFailure: (cause) => new g.CredentialRefused({ cause })
				})
			)
	}))
})
```

And `./src/installations.ts`, kept lazily imported so `migrate`, `drift`, `roles`, `uninstall`, and `names` load zero
schema code and `generate`/`check` run offline in CI without database credentials:

```ts
import { Blog, Web } from "./schema.ts"

export const schema = Blog
export const logins = [Web] as const
```

### 4. Generate, check and migrate

```sh
pnpm exec grizzle generate grizzle.config.ts
pnpm exec grizzle check grizzle.config.ts
pnpm exec grizzle migrate grizzle.config.ts --lock-wait 30
```

`generate` deterministically writes:

- `migrations/blog/1_init/` — numbered, reviewable SQL files and `meta.json`
- `migrations/blog/snapshot.json` and `manifest.json` — the committed, sealed snapshot
- `migrations/blog/served/web.json` and `served/web.ts` — compiled statements, plan advice, codecs, and the typed runtime module, with `served/web.json.mjs` and `served/web.json.d.mts`, the module's loader of the JSON and the declaration TypeScript reads in its place
- `migrations/blog/openapi/web.json` — the login's OpenAPI 3.2 document (including wire metadata for clients and CLI generation)

Here is the start of `02-structure.sql`:

```sql
CREATE TABLE "blog_blog"."post" (
  "org" "__grizzle_blog"."text_xbzcprbbmo" COMPRESSION lz4 NOT NULL,
  "slug" "__grizzle_blog"."text_o4zkxhedpj" COMPRESSION lz4 NOT NULL,
  "author" "__grizzle_blog"."text_adx22gbkiq" COMPRESSION lz4 NOT NULL,
  "title" "__grizzle_blog"."text_dfzvzauahk" COMPRESSION lz4 NOT NULL,
  "body" "pg_catalog"."text" COMPRESSION lz4 COLLATE "pg_catalog"."pg_c_utf8" NOT NULL,
  "status" "blog_blog"."status" NOT NULL,
  CONSTRAINT "__post_pk_dyy23qj6j2" PRIMARY KEY ("org", "slug"),
  CONSTRAINT "__post_nfc_title_j6zlb2ytqi" CHECK (("pg_catalog"."octet_length"("title") = "pg_catalog"."char_length"("title") OR "__grizzle_blog"."row_shs7nblwj5"("title")) IS TRUE),
  CONSTRAINT "__post_nfc_body_n6osp36yhd" CHECK (("pg_catalog"."octet_length"("body") = "pg_catalog"."char_length"("body") OR "__grizzle_blog"."row_satmyic4tj"("body")) IS TRUE)
);
```

`grizzle names grizzle.config.ts` lists every hashed identifier and its comment. `grizzle migrate` applies pending
migrations, creates the `blog__web` login role (with no password) and `blog__member` NOLOGIN role, and verifies the live
database catalog against `snapshot.json` with zero drift.

### 5. Serve it: in-process or over HTTP

In your server (`app/posts/route.ts`), import the generated `served/web.ts` module — it references your schema only by
`import type`, so zero schema or compiler code runs in production:

```ts
import net from "node:net"
import * as gRuntime from "@bjornpagen/grizzle/runtime"
import { verifyToken } from "@clerk/backend"
import { Config, Effect, ManagedRuntime, Result } from "effect"
import pgDriver from "pg"
import { caPem, clerkJwtKey } from "../../certs.ts"
import WebServed from "../../migrations/blog/served/web.ts"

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
```

Or mount every role and program of a login over HTTP/SSE in one call and consume it from any browser or `fetch` runtime
with full type safety:

```ts
import * as gClient from "@bjornpagen/grizzle/client"
import * as gHttp from "@bjornpagen/grizzle/http"
import { Effect, Redacted, Result } from "effect"
import { sessionToken } from "./auth.ts"
import type { Web } from "./src/schema.ts"
import webOpenApi from "./migrations/blog/openapi/web.json" with { type: "json" }
import WebServed from "./migrations/blog/served/web.ts"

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
```

## What grizzle compiles and enforces

- **Types, natural keys and closed-by-default relations.** Fields are exact PostgreSQL value sets: `int2`, `int4`,
  `int8`, `natural`, `numeric(p, s)`, `exactInteger`, `exactMoney`, `float4`, `float8`, `money`, `bool`, `date`,
  `bytea`, `uuid`, `sha256`, `inet`, `cidr`, `vector(n)`, `str.regex`, `str.bytes`, `range`,
  `closedId`, `bit`, `variant`, `domain`, `instant`, `place`, `generated`, and `searchDocument`. There are no nullable
  columns, no minted surrogate IDs (`serial`/`uuidv7` are compile-time refusals), and no silent hashing (keys hold
  bounded values as themselves or explicit `g.sha256` digests). Every relation is closed (insert-only) unless explicitly
  opened with `g.mutable` inside a `g.unit`. `@bjornpagen/grizzle/domain` derives Effect Schema decoders (`schemaOf`)
  and host variant digests (`digestOf`) directly from field definitions. ([docs/schema.md "Tables and types"](docs/schema.md#tables-and-types))
- **Laws, maintained state and composition.** Declare `g.key`, `g.contained` (foreign keys and temporal `PERIOD`
  coverage), `g.mirrors`, `g.check`, `g.counted` / `g.ordered` / `g.tree` families with `g.fold` monoids, `g.derived`
  tables (automatically stored and kept in sync at `COMMIT` when unit-local with bounded upkeep, or evaluated live
  otherwise), `g.records` (tables that store and reload nested query results), `g.fn` (typed SQL and PL/pgSQL declared
  functions), multi-level `g.schema.extend` hierarchies, and reusable `g.fragment` libraries. ([docs/schema.md "Rules"](docs/schema.md#rules),
  [docs/schema.md "Derived tables"](docs/schema.md#derived-tables), [docs/schema.md "Fragments"](docs/schema.md#fragments))
- **Queries, search and transactional writes.** Queries are Datalog-style rules (`g.query(S).rule(...)`) supporting
  aggregates (keyed so joins never double-count), `.attach` nested relations, `.recursive` walks, `g.paged` keyset and
  positioned windows, `g.query(S).reads(...)` multi-read snapshots, `g.clocked` database-clock bindings (with
  deterministic `compileServedMoved` / `Db.openMoved` for `TestClock` tests), HNSW vector `.approximateNearest`, GIN
  full-text `searchDocument` + `g.Search`, and hybrid search. Writes are `g.ChangeSet` programs (`insert`, `put`,
  `delete`, `insertAll`, `sequence`, read-backs) plus `g.race` for lock-free first-come-first-held claims and `g.series`
  for gapless sequences. ([docs/reads-and-writes.md "Queries"](docs/reads-and-writes.md#queries),
  [docs/reads-and-writes.md "Writes"](docs/reads-and-writes.md#writes))
- **Proven plans and automatic indexing.** `grizzle generate` derives the minimal covering set of B-tree, partial, hash,
  GiST, GIN, and HNSW indexes from every rule and workload program, resolves every read to its index, emits `pg_plan_advice`
  so PostgreSQL executes the proven plan instead of guessing from stale stats, and fails compilation on any unindexed
  keyed read. Inspect plans, whole-call costs and statement bounds at any time with `explain`, `explainAnalyze`, `measure`,
  `gCompile.indexesOf`, and `gCompile.plannedQueriesOf`. ([docs/limits.md "Keys and
  indexes"](docs/limits.md#keys-and-indexes),
  [docs/operations.md "Plan advice"](docs/operations.md#plan-advice))
- **Lock-ordered `READ COMMITTED` writes.** Every write runs `READ COMMITTED` in 1–2 pipelined flights — never
  `SERIALIZABLE` and never interactive transactions. `grizzle generate` proves every read, write, and constraint check
  against declared `g.unit` advisory locks, assigns a global cycle-free lock order (refusing unsafe sites as
  `BorrowRefused` or `LockOrderCycle`), and acquires all locks in one upfront statement so concurrent writes serialize
  cleanly without automatic retries. ([docs/errors-and-concurrency.md "READ COMMITTED writes"](docs/errors-and-concurrency.md#read-committed-writes))
- **Every call by your deadline.** A call's type requires its caller's deadline (`gRuntime.Deadline.provide(sla)`, an
  `sla` read once by `gRuntime.Sla.parse`), which bounds every wait of it: the pool, the connection and every answer, a
  write's COMMIT's among them. A server that accepts and never answers, a failover's proxy or a half-open connection
  ends the call at its deadline, `unavailable` (`timedOut`) where nothing committed and `commitUnknown` once COMMIT was
  sent, its session destroyed and its pool's permit back. grizzle states no bound of its own.
  ([docs/errors-and-concurrency.md "Deadlines"](docs/errors-and-concurrency.md#deadlines))
- **Live reactive streams, HTTP/SSE, typed client and CLI generation.** Any non-`answered` read exposes `.watch(input)`,
  returning an Effect `Stream` of `reset` / `upsert` / `remove` / `ready` events driven by `gRuntime.LiveSource.layer`
  (PostgreSQL logical replication decoding `pgoutput` on a leader session with HMAC-sealed `LISTEN/NOTIFY` fan-out).
  `@bjornpagen/grizzle/http` mounts logins as `POST /<login>/<role>/<program>` SSE endpoints; `@bjornpagen/grizzle/client`
  types browser/fetch calls from the login's type and `openapi/<login>.json`; and `packages/cli-generator` turns any
  login's OpenAPI 3.2 document into a standalone Effect CLI (`<app> <role> <program> [--follow]`). ([docs/reads-and-writes.md "Reading"](docs/reads-and-writes.md#reading),
  [docs/access.md "CLIs for logins"](docs/access.md#clis-for-logins))
- **Access control and direct SQL parity.** `g.role` exposes whole tables or security-barrier query views, binds
  `g.context.claims` and `g.context.claim` token claims and server-only `g.context.attested` facts, and optionally
  scopes every unit-member read and write through `scope`. Tables with partial write entries get PostgreSQL row-level security; `g.login` defines the PostgreSQL
  trust boundary and connection pool. Direct SQL sessions (`psql`, scripts, other services) meet the exact same roles and
  laws. ([docs/access.md "Security model"](docs/access.md#security-model))

## Cookbook

Recipes below omit shared imports (`g` is `@bjornpagen/grizzle`, `gRuntime` `@bjornpagen/grizzle/runtime`, `gCompile`
`@bjornpagen/grizzle/compile`) and reuse `UserId`, `OrgId`, `Slug`, `Title`, and `Org` from the quick start.

### Multi-tenant isolation with scoped roles

```ts
const ProjectKey = g.str.regex("^[A-Z]{2,8}$")

export const Task = g.relation(
	"Task",
	{ org: OrgId, project: ProjectKey, number: g.natural, title: Title, done: g.bool },
	["org", "project", "number"]
)
export const Tracker = g.schema(
	"Tracker",
	[Task],
	[g.unit("Org", { org: OrgId }, "keyed"), g.mutable(Task)]
)

/** The organization the caller's token names. */
const callersOrg = g.query(Tracker).rule((r) => {
	const { id } = g.v(Org, "org")
	return r.match(Org, { id }).find({ org: id })
})

export const Teammate = g.role(Tracker, "teammate", g.wholeEntriesOf(Tracker), {
	writes: { Task: "write" },
	contexts: [Org],
	scope: { Org: callersOrg }
})

/** A project's open tasks. No organization in sight: the role's scope supplies it. */
export const openTasks = g.query(Tracker).rule((r) => {
	const { project, number, title } = g.v(Task, "task")
	return r
		.match(Task, { project, number, title, done: false })
		.where(g.Logic.eq(project, g.param("project", ProjectKey)))
		.find({ number, title })
})
```

`g.unit("Org", { org: OrgId }, "keyed")` puts every table keyed leading with `org` under one unit. `scope: { Org: callersOrg }` restricts
every read on `Teammate` to the caller's org and refuses any out-of-org write as `outsideWorld` before storing anything:

```ts
import TrackerServed from "./migrations/tracker/served/tracker.ts"

/** The caller's token names their organization; every read and write is held to it. */
export const projectTasks = (token: string, project: string) =>
	Effect.gen(function* () {
		const db = yield* gRuntime.Db.open(TrackerServed.roles.teammate, { token })
		return yield* db.workload.openTasks.once({ params: { project }, facts: {} })
	})
```

Opening a token-reading role without a token is a compile error:

```ts
export const tokenless =
	// @ts-expect-error -- refused: Db.open of a role that reads the token takes the token
	gRuntime.Db.open(TrackerServed.roles.teammate, {})
```

### Nested Top-N aggregates with exact types

```ts
const microsKey = Symbol("Micros")
const millisKey = Symbol("Millis")
/** Millionths of a dollar, never negative; milliseconds since the epoch. */
const Micros = g.domain(microsKey, "Micros", g.int8, (m) => g.Logic.ge(m, 0n))
const Millis = g.domain(millisKey, "Millis", g.int8)
const RequestId = g.str.regex("^req_[0-9A-Za-z]{1,64}$")
const Workspace = g.str.regex("^ws_[0-9a-z]{1,32}$")
const Model = g.str.regex("^[a-z0-9.-]{1,64}$")

/** One API call, keyed by the gateway's request id. */
export const Call = g.relation(
	"Call",
	{ id: RequestId, workspace: Workspace, model: Model, at: Millis, cost: Micros },
	["id"]
)
export const Usage = g.schema("Usage", [Call], [])

/** Each workspace's spend, with its three costliest models. */
export const topModels = g
	.query(Usage)
	.rule((r) => {
		const { id, workspace, cost } = g.v(Call, "call")
		return r.match(Call, { id, workspace, cost }).find({ workspace, spend: r.sum(cost) })
	})
	.attach(
		"models",
		(w) =>
			g
				.query(Usage)
				.rule((r) => {
					const { id, model, cost } = g.v(Call, "call")
					return r
						.match(Call, { id, workspace: w.workspace, model, cost })
						.find({ model, calls: r.count(), spend: r.sum(cost) })
				})
				.orderBy(["spend", "desc"])
				.take(3),
		"array"
	)
```

`g.HeadOf<typeof topModels>` infers the nested shape with exact `bigint` counts and arbitrary-precision `g.Numeric` sums,
while `g.domain` makes `Micros` nominal (only the holder of `microsKey` can mint one via `g.mintOf(microsKey)` or
`gDomain.schemaOf(Micros, microsKey)`):

```ts
type TopModelsRow = {
	readonly workspace: string
	readonly spend: g.Numeric
	readonly models: ReadonlyArray<{
		readonly model: string
		readonly calls: bigint
		readonly spend: g.Numeric
	}>
}
```

Aggregates require binding a key of every matched source so joins cannot silently double-count:

```ts
g.query(Usage).rule((r) => {
	const { model, cost } = g.v(Call, "call")
	return (
		r
			.match(Call, { model, cost })
			// @ts-expect-error -- refusal: a sum reads each fact it matches once, by a key: bind a key of every source the rule matches, or match a query of the distinct values
			.find({ model, spend: r.sum(cost) })
	)
})
```

### Recursive trees of any depth

```ts
const FolderId = g.str.regex("^f_[0-9a-z]{1,24}$")

export const Folder = g.relation("Folder", { id: FolderId, name: Title }, ["id"])
/** A folder's parent: at most one, so the folders form trees. */
export const Parent = g.relation("Parent", { child: FolderId, parent: FolderId }, ["child"])
export const File = g.relation("File", { folder: FolderId, name: Title, bytes: g.natural }, [
	"folder",
	"name"
])
export const Drive = g.schema(
	"Drive",
	[Folder, Parent, File],
	[
		g.contained(g.on(Parent, "child"), g.on(Folder, "id")),
		g.contained(g.on(Parent, "parent"), g.on(Folder, "id")),
		g.contained(g.on(File, "folder"), g.on(Folder, "id"))
	]
)

/** A folder and every folder below it, at any depth. */
const subtree = g.query(Drive).recursive("Subtree", {
	row: { folder: FolderId },
	base: [
		(r) => {
			const { id } = g.v(Folder, "folder")
			return r
				.match(Folder, { id })
				.where(g.Logic.eq(id, g.param("root", FolderId)))
				.find({ folder: id })
		}
	],
	rec: [
		(r, self) => {
			const { folder } = g.v(self, "self")
			const { child } = g.v(Parent, "parent")
			return r
				.match(self, { folder })
				.match(Parent, { child, parent: folder })
				.find({ folder: child })
		}
	]
})

/** Bytes per folder under a root. */
export const folderSizes = g.query(Drive).rule((r) => {
	const tree = subtree.bind({ root: g.param("root", FolderId) })
	const { folder } = g.v(tree, "tree")
	const { name, bytes } = g.v(File, "file")
	return r
		.match(tree, { folder })
		.match(File, { folder, name, bytes })
		.find({ folder, bytes: r.sum(bytes) })
})
```

### A forest scoped by its release

A `g.tree` is keyed by its root fields, then its drawn `start`. Each value of the root fields is one tree, so every
parent lies in its own tree, and every constraint, index and interval the tree installs is led by the root fields. Here
each release's framework is one outline. A tree's row is a place, never an identity: the standard at a place is a
natural key of a relation of its own, which the outline references, so one standard stands at as many places as the
frameworks put it. The edges between standards are acyclic because each one ascends a rank its two ends hold.

```ts
const StandardId = g.str.regex("^[A-Za-z0-9.-]{1,64}$")
const FrameworkId = g.str.regex("^[a-z0-9-]{1,32}$")

export const Standard = g.relation("Standard", { release: g.int4, id: StandardId, rank: g.int4 }, [
	"release",
	"id"
])
/** An edge of a release's standards: its parent's rank is below its child's, so no edges close a cycle. */
export const StandardChild = g.relation(
	"StandardChild",
	{
		release: g.int4,
		parent: StandardId,
		child: StandardId,
		parentRank: g.int4,
		childRank: g.int4
	},
	["release", "parent", "child"]
)
/** Each framework's outline in a release, one tree: a standard at each place, each place keyed by its pre-order start. */
export const Outline = g.relation(
	"Outline",
	{
		release: g.int4,
		framework: FrameworkId,
		start: g.drawn(g.natural),
		end: g.drawn(g.natural),
		parent: g.drawn(g.natural),
		at: g.drawn(g.natural),
		children: g.drawn(g.natural),
		standard: StandardId
	},
	["release", "framework", "start"]
)
export const Standards = g.schema(
	"Standards",
	[Standard, StandardChild, Outline],
	[
		g.tree(Outline, "parent", "at", "children"),
		g.contained(g.on(Outline, "release", "standard"), g.on(Standard, "release", "id")),
		g.contained(
			g.on(StandardChild, "release", "parent", "parentRank"),
			g.on(Standard, "release", "id", "rank")
		),
		g.contained(
			g.on(StandardChild, "release", "child", "childRank"),
			g.on(Standard, "release", "id", "rank")
		),
		g.check("EdgesDescend", StandardChild, (e) => g.Logic.lt(e.parentRank, e.childRank))
	]
)

/** The standards below a place of an outline, in pre-order: one range scan of the outline's primary key. */
export const below = g.query(Standards).rule((r) => {
	const release = g.param("release", g.int4)
	const framework = g.param("framework", FrameworkId)
	const place = g.param("place", g.natural)
	const { end } = g.v(Outline, "place")
	const { start, standard } = g.v(Outline, "below")
	return r
		.match(Outline, { release, framework, start: place, end })
		.match(Outline, { release, framework, start, standard })
		.where(g.Logic.and([g.Logic.gt(start, place), g.Logic.lt(start, end)]))
		.find({ start, standard })
})
```

### Temporal no-overlap booking and coverage

```ts
const minuteKey = Symbol("Minute")
/** Minutes since the epoch. */
const Minute = g.domain(minuteKey, "Minute", g.int8)
const RoomName = g.str.regex("^[A-Za-z0-9 -]{1,64}$")

export const Room = g.relation("Room", { name: RoomName }, ["name"])
/** When a room is open: a room's openings never overlap. */
export const Opening = g.relation("Opening", { room: RoomName, hours: g.range(Minute) }, [
	"room",
	"hours"
])
/** A booking: a room's bookings never overlap, and each is covered by the room's openings. */
export const Booking = g.relation(
	"Booking",
	{ room: RoomName, during: g.range(Minute), by: UserId },
	["room", "during"]
)
export const Rooms = g.schema(
	"Rooms",
	[Room, Opening, Booking],
	[
		g.contained(g.on(Opening, "room"), g.on(Room, "name")),
		g.contained(g.on(Booking, "room", "during"), g.on(Opening, "room", "hours"))
	]
)
```

A key holding a `g.range` becomes a PostgreSQL 19 `WITHOUT OVERLAPS` key, and `g.contained` over ranges becomes a
temporal `PERIOD` foreign key:

```sql
  CONSTRAINT "__booking_pk_tzyi2pgieq" PRIMARY KEY ("room", "during" WITHOUT OVERLAPS),
ALTER TABLE "rooms_rooms"."booking" ADD CONSTRAINT "__booking_fk_room_during_254p6ghcbd" FOREIGN KEY ("room", PERIOD "during") REFERENCES "rooms_rooms"."opening" ("room", PERIOD "hours") MATCH SIMPLE DEFERRABLE INITIALLY DEFERRED;
```

### Maintained budgets and self-balancing books

`g.counted` and `g.fold` maintain exact counts and monoid totals on the owner row in the same transaction, so concurrent
writes serialize on the unit and a plain `CHECK` enforces the invariant:

```ts
const toMicros = g.mintOf(microsKey)
const PaymentId = g.str.regex("^pi_[0-9A-Za-z]{1,64}$")

export const Grant = g.relation(
	"Grant",
	{
		id: PaymentId,
		amount: Micros,
		debits: g.drawn(g.natural),
		spent: g.accumulated(Micros, toMicros(0n), microsKey)
	},
	["id"]
)
export const Debit = g.relation("Debit", { call: RequestId, grant: PaymentId, amount: Micros }, [
	"call"
])

const grantDebits = g.counted(g.on(Debit, "grant"), g.fin(Grant, "debits"))

export const Credits = g.schema(
	"Credits",
	[Grant, Debit],
	[
		grantDebits,
		g.fold(grantDebits, g.Monoid.sum, g.on(Debit, "grant", "amount"), g.on(Grant, "id", "spent")),
		g.check("WithinGrant", Grant, (g1) => g.Logic.le(g1.spent, g1.amount)),
		g.unit("Grant", { id: PaymentId }, "keyed"),
		g.mutable(Grant)
	]
)

export const charge = g.ChangeSet.empty(Credits).insert(Debit, [])
```

The same primitive enforces double-entry accounting on a closed journal entry:

```ts
const Account = g.str.regex("^[a-z][a-z_]{0,63}$")
const EntryId = g.str.regex("^JE-[0-9]{1,12}$")

export const Entry = g.relation(
	"Entry",
	{ id: EntryId, memo: Title, postings: g.drawn(g.natural), total: g.accumulated(g.int8, 0n) },
	["id"]
)
export const Posting = g.relation("Posting", { entry: EntryId, account: Account, amount: g.int8 }, [
	"entry",
	"account"
])

const entryPostings = g.counted(g.on(Posting, "entry"), g.fin(Entry, "postings"))

export const Books = g.schema(
	"Books",
	[Entry, Posting],
	[
		entryPostings,
		g.fold(
			entryPostings,
			g.Monoid.sum,
			g.on(Posting, "entry", "amount"),
			g.on(Entry, "id", "total")
		),
		g.check("Balanced", Entry, (e) => g.Logic.eq(e.total, 0n))
	]
)

export const record = g.ChangeSet.empty(Books).insert(Entry, []).insert(Posting, [])
```

`grizzle generate` enforces `Balanced` as a native column check:

```sql
  "total" bigint NOT NULL,
  CONSTRAINT "balanced" CHECK (("total" = 0::bigint) IS TRUE),
```

### Tagged variants and unordered rosters

```ts
const InvoiceId = g.str.regex("^in_[0-9A-Za-z]{1,64}$")
const ChargeId = g.str.regex("^ch_[0-9A-Za-z]{1,64}$")

export const InvoiceStatus = g.closed.unordered("InvoiceStatus", ["open", "paid", "void"])
/** An invoice is open, paid by a charge, or void for a reason. */
export const InvoiceState = g.variant("InvoiceState", InvoiceStatus, {
	open: {},
	paid: { charge: ChargeId },
	void: { reason: Title }
})
export const Invoice = g.relation.generated(
	"Invoice",
	{ id: InvoiceId, org: OrgId, state: InvoiceState },
	["id"],
	(i) => ({ status: g.generated(g.closedId(InvoiceStatus), InvoiceState.tag(i.state)) })
)
export const Invoices = g.schema(
	"Invoices",
	[InvoiceStatus, InvoiceState, Invoice],
	[g.unit("Invoice", { id: InvoiceId }, "keyed"), g.mutable(Invoice)]
)

export const invoice = g.query(Invoices).rule((r) => {
	const { id, state } = g.v(Invoice, "invoice")
	return r
		.match(Invoice, { id, state })
		.where(g.Logic.eq(id, g.param("id", InvoiceId)))
		.find({ id, state })
})

/** Pay an open invoice: its state becomes `paid`, carrying the charge. */
export const pay = g.ChangeSet.empty(Invoices).put(
	Invoice,
	g.query(Invoices).rule((r) => {
		const { org } = g.v(Invoice, "invoice")
		return r.match(Invoice, { id: g.param("invoice", InvoiceId), org, status: "open" }).find({
			id: g.param("invoice", InvoiceId),
			org,
			state: InvoiceState.make("paid", { charge: g.param("charge", ChargeId) })
		})
	})
)
```

`state` is a discriminated union (`{ tag: "open" } | { tag: "paid"; charge: string } | { tag: "void"; reason: string }`)
whose arm constraints PostgreSQL enforces, while the generated `status` column supports fast filtering. Unordered rosters
refuse ordering at compile time:

```ts
g.query(Invoices)
	.rule((r) => {
		const { id, status } = g.v(Invoice, "invoice")
		return r.match(Invoice, { id, status }).find({ id, status })
	})
	// @ts-expect-error -- refusal: a closed id of a closed.unordered roster has no order: declare its roster closed.ordered to compare or order by its handles
	.orderBy(["status", "asc"])
```

### Natural keys and closed-by-default facts

`g.instant` stamps commit-ordered database instants per scope, and `g.sha256` keys by an explicit 32-byte digest:

```ts
/** A sign-in: the user, and the instant the database stamped it at. */
export const SignIn = g.relation("SignIn", { user: UserId, at: g.instant }, ["user", "at"])
/** An API key, keyed by the SHA-256 of its secret: the table never holds the secret. */
export const ApiKey = g.relation("ApiKey", { org: OrgId, digest: g.sha256, name: Title }, [
	"org",
	"digest"
])
export const Auth = g.schema("Auth", [SignIn, ApiKey], [g.key(g.on(ApiKey, "digest"))])

export const signIn = g.ChangeSet.empty(Auth).insert(
	SignIn,
	g.query(Auth).rule((r) => r.find({ user: g.param("user", UserId) }))
)
```

Relations are closed (append-only) unless declared `g.mutable` inside a unit. Record domain events as new facts and
open only genuinely mutable state:

```ts
const OrderId = g.str.regex("^ord_[0-9A-Za-z]{1,32}$")

/** An order, and its cancellation: two facts, each inserted once. */
export const Order = g.relation("Order", { id: OrderId, customer: UserId, total: Micros }, ["id"])
export const Cancelled = g.relation("Cancelled", { order: OrderId, reason: Title }, ["order"])

/** A cart's lines change until checkout: open, inside the cart's unit. */
export const CartLine = g.relation("CartLine", { cart: UserId, sku: Slug, quantity: g.natural }, [
	"cart",
	"sku"
])

export const Shop = g.schema(
	"Shop",
	[Order, Cancelled, CartLine],
	[
		g.contained(g.on(Cancelled, "order"), g.on(Order, "id")),
		g.unit("Cart", { cart: UserId }, "keyed"),
		g.mutable(CartLine)
	]
)

/** Orders still live: the ones with no cancellation. */
export const liveOrders = g.query(Shop).rule((r) => {
	const { id, customer, total } = g.v(Order, "order")
	return r
		.match(Order, { id, customer, total })
		.where(r.not(Cancelled, { order: id }))
		.find({ id, customer, total })
})

export const cancel = g.ChangeSet.empty(Shop).insert(Cancelled, [])
export const setQuantity = g.ChangeSet.empty(Shop).put(CartLine, [])
```

Deleting from a closed relation doesn't compile:

```ts
// @ts-expect-error -- refusal: a delete of a closed relation: its facts are inserted, never changed or deleted; declare it mutable inside a unit, or record the change as an inserted fact
g.ChangeSet.empty(Shop).delete(Order, [])
```

### Keyset paging, derived rollups and layered schemas

```ts
/** A workspace's calls, newest first. */
export const callLog = g
	.query(Usage)
	.rule((r) => {
		const { id, model, at, cost } = g.v(Call, "call")
		return r
			.match(Call, { id, workspace: g.param("workspace", Workspace), model, at, cost })
			.find({ id, model, at, cost })
	})
	.orderBy(["at", "desc"])

/** Calls and spend per workspace and model: a query you read like a table. */
export const ModelSpend = g.derived(
	"ModelSpend",
	g.query(Usage).rule((r) => {
		const { id, workspace, model, cost } = g.v(Call, "call")
		return r
			.match(Call, { id, workspace, model, cost })
			.find({ workspace, model, calls: r.count(), spend: r.sum(cost) })
	})
)
export const Reporting = g.schema.extend([Usage], "Reporting", [ModelSpend], [])

export const spendByModel = g.query(Reporting).rule((r) => {
	const { model, calls, spend } = g.v(ModelSpend, "row")
	return r
		.match(ModelSpend, { workspace: g.param("workspace", Workspace), model, calls, spend })
		.find({ model, calls, spend })
})

export const Analyst = g.role(Reporting, "analyst", g.wholeEntriesOf(Reporting), {
	writes: {},
	contexts: [],
	scope: {}
})
export const UsageApi = g.login(Reporting, "usage_api", [Analyst], {
	connections: 20,
	sla: { millis: 5_000 },
	workload: [
		g.workload(Analyst, {
			callLog: g.answered(g.paged(callLog)),
			topModels: g.answered(topModels),
			spendByModel: g.answered(spendByModel)
		})
	]
})
```

`grizzle generate` derives the index `callLog` needs automatically:

```sql
CREATE INDEX "__call_ix_workspace_at_id_txjpwdbrfr" ON "reporting_usage"."call" USING btree ("workspace", "at", "id" DESC);
```

Each page seeks by keyset anchor in one index range:

```ts
import UsageServed from "./migrations/reporting/served/usage_api.ts"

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
```

`g.schema.extend` layers schemas cleanly — each level gets its own PostgreSQL schema, installs together under one
migrations directory, and references lower levels with plain `g.contained`:

```ts
/** A course catalog, maintained on its own... */
export const Course = g.relation("Course", { slug: Slug, title: Title }, ["slug"])
export const Catalog = g.schema("Catalog", [Course], [])

/** ...and enrollments over it: each enrollment's course is one the catalog holds. */
export const Enrollment = g.relation("Enrollment", { student: UserId, course: Slug }, [
	"student",
	"course"
])
export const School = g.schema.extend(
	[Catalog],
	"School",
	[Enrollment],
	[g.contained(g.on(Enrollment, "course"), g.on(Course, "slug"))]
)

/** A student's courses, with their titles: one query across both levels. */
export const myCourses = g.query(School).rule((r) => {
	const { course } = g.v(Enrollment, "enrollment")
	const { title } = g.v(Course, "c")
	return r
		.match(Enrollment, { student: g.param("student", UserId), course })
		.match(Course, { slug: course, title })
		.find({ course, title })
})
```

### Typed Effect errors and host preview testing

Writes return `accepted` or `unchanged`, and every failure is a tagged `CallError` (`refused`, `outsideWorld`,
`transient`, `stale`, `paramRejected`, `unavailable`, `commitUnknown`, and more) with `retry: "safe" | "never"`.
grizzle never retries silently:

```ts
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
```

For fast unit tests without a database, `@bjornpagen/grizzle/compile` evaluates writes and rows on the host
(`insertPreview`, `rowEvaluator`, `lawsOf`, `compileServed`, `compileServedMoved`):

```ts
const preview = Result.getOrThrow(gCompile.insertPreview(Books))
const stored = Result.getOrThrow(
	preview({
		Entry: [{ id: "JE-1", memo: "Rent" }],
		Posting: [
			{ entry: "JE-1", account: "rent", amount: 1200n },
			{ entry: "JE-1", account: "cash", amount: -1200n }
		]
	})
)
assert.deepEqual(stored.Entry, [{ id: "JE-1", memo: "Rent", postings: 2n, total: 0n }])
```

## Requirements

- **PostgreSQL 19 with `pg_plan_advice` loaded in every session.** Set
  `ALTER DATABASE <database> SET session_preload_libraries = 'pg_plan_advice'` or add it to `shared_preload_libraries`.
  `grizzle migrate` and `Db` transactions refuse any session without it.
- **Server settings verified by `grizzle migrate`.** `block_size` 8192 (default), `max_stack_depth` >= 2MB,
  `wal_level` `replica` or `logical` where an installation has a live source, and `max_locks_per_transaction` sized for
  each migration transaction's lock demand (use `gLocks.migrationLocks` to size test clusters).
- **Locale and extensions.** UTF8 database with builtin `C.UTF-8` locale on a host with OS locale `C.UTF-8`.
  `btree_gist` must be available; `pgvector` 0.8.7 is needed only for `g.vector` fields.
- **Migration role.** Owns the database, has `CREATEROLE` and `pg_signal_backend`, and needs no superuser.
- **Direct connection.** No PgBouncer. Over TCP, grizzle enforces TLS 1.3 with `X25519MLKEM768`,
  `TLS_AES_256_GCM_SHA384` / `TLS_CHACHA20_POLY1305_SHA256`, ALPN `postgresql`, and verify-full (server built against
  OpenSSL 3.5+); local processes may use `unixSocket`, and edge runtimes `webSocket` (`wss:`).
- **Node 26+**, with `effect` 4.1.2+ (4.x) and `pg` 8.23.1+ (8.x), one copy of each beside grizzle.
- **TypeScript 7.1+ for grizzle-text.** `packages/text` needs `lib` `es2026` or later (first in TypeScript 7.1, for
  `Map.prototype.getOrInsertComputed` and `Uint8Array.fromBase64`) and `types: ["node"]` (for `TextEncoder` and
  `TextDecoder`), and holds with `strict` off: `packages/text/tsconfig.floor.json` is that floor, run by its typecheck.

See [docs/operations.md "Requirements in full"](docs/operations.md#requirements-in-full) for the full checklist.

## Install

grizzle is consumed as a git submodule pinned by commit. Four of its packages join your pnpm workspace and run directly
from TypeScript source via Node 26 type stripping (no build step):

```sh
git submodule add -b main https://github.com/bjornpagen/grizzle.git vendor/grizzle
```

Add the four packages and shared catalog versions (matching `vendor/grizzle/pnpm-workspace.yaml`) to `pnpm-workspace.yaml`:

```yaml
# pnpm-workspace.yaml
packages:
  - vendor/grizzle/packages/engine
  - vendor/grizzle/packages/grizzle
  - vendor/grizzle/packages/openapi
  - vendor/grizzle/packages/text
catalog:
  "@effect/platform-node": 4.1.4
  "@types/pg": 8.23.1
  arkregex: 0.0.15
  effect: 4.1.4
  pg: 8.23.1
```

Depend on `@bjornpagen/grizzle` beside `effect` and `pg` in `package.json`, then run `pnpm install`:

```json
{
  "type": "module",
  "dependencies": {
    "@bjornpagen/grizzle": "workspace:*",
    "effect": "catalog:",
    "pg": "catalog:"
  },
  "devDependencies": {
    "@types/pg": "catalog:"
  }
}
```

Enable `allowImportingTsExtensions` and `nodenext` (or `bundler`) module resolution in `tsconfig.json`:

```json
{
  "compilerOptions": {
    "module": "nodenext",
    "moduleResolution": "nodenext",
    "allowImportingTsExtensions": true,
    "noEmit": true
  }
}
```

### Entry points

Import each entry as a namespace (`import * as g from "@bjornpagen/grizzle"`, `gRuntime`, `gDomain`, `gClient`,
`gHttp`, `gCompile`, `gDynamic`, `gLocks`, `gDeploy`):

| Import | As | What it holds |
| --- | --- | --- |
| `@bjornpagen/grizzle` | `g` | Schema, rule, query, ChangeSet, role, login, and workload builders, `defineConfig`, `CredentialRefused` and `CredentialUnavailable`. Loads no compiler. |
| `@bjornpagen/grizzle/runtime` | `gRuntime` | Production runtime: `DbLayer`, `Db`, `Deadline`, `Sla`, `LiveSource`, `roleNameOf`, `servedLogin`, and all runtime errors, `CredentialRefused` and `CredentialUnavailable` among them. Loads no compiler or schema. |
| `@bjornpagen/grizzle/domain` | `gDomain` | `schemaOf` (Effect Schema boundary decoders derived from fields) and `digestOf` (host variant digests). |
| `@bjornpagen/grizzle/http` | `gHttp` | Serve logins over HTTP/SSE: `httpHandler`, `nodeListener`, `httpRoutes`. |
| `@bjornpagen/grizzle/client` | `gClient` | Browser-safe typed HTTP client over a login's OpenAPI document: `clientOf`, `clientCalls`, `handlerClient`, and the value constructors an input holds (`Numeric`, `Money`, `Vector`, `Sha256`, `Uuid`, `Inet`, `Cidr`). A client's input takes a domain's value at its base type, which the server's door and PostgreSQL judge, and a set over a roster as a plain `Set` of the roster's handles. |
| `@bjornpagen/grizzle/compile` | `gCompile` | In-process compiler tools for tests: `compileServed`, `compileServedMoved`, `insertPreview`, `rowEvaluator`, `lawsOf`, `indexesOf`, `plannedQueriesOf`. |
| `@bjornpagen/grizzle/dynamic` | `gDynamic` | Builders for relations, rosters, and `records` whose names are determined at runtime. |
| `@bjornpagen/grizzle/locks` | `gLocks` | `migrationLocks`: peak lock demand of a migrations directory; `maxLocksPerTransactionFor`, `maxConnectionsFor`, `lockTableCapacity`: PostgreSQL's lock-table law, to size a cluster by that demand. |
| `@bjornpagen/grizzle/deploy` | `gDeploy` | `migrate`, `drift`, `roles`, `uninstall`: the commands over a configuration's committed migrations as Effects over its `Deployment`, the command line's own code path, refused with `CliError` or `MigrateError`. |

## CLI, configuration and connecting

### Commands

```text
grizzle generate <config> [--name <name>] [--installation <key>] [--rename <old>=<new>]... [--drop <old>]...
                 [--writes <Relation>(<field>, ...)]... [--phases]
grizzle generate <config> --custom --name <name> [--installation <key>] [--phases]
grizzle draft-key <config> [generate's options]
grizzle check <config> [--phases]
grizzle plan <config> [--installation <key>] [--former-role-prefix <prefix>]
grizzle migrate <config> --lock-wait <seconds> [--installation <key>] [--former-role-prefix <prefix>]
                [--ready line|file:<path>]
grizzle drift <config> [--installation <key>]
grizzle vacuum-analyze <config> [--installation <key>]
grizzle reindex <config> [--installation <key>]
grizzle names <config> [--installation <key>]
grizzle roles <config> [--installation <key>]
grizzle uninstall <config> [--installation <key>]
```

| Command | What it does |
| --- | --- |
| `generate` | Deterministically drafts the next migration from schema diffs against the committed snapshot (never the live DB); `--custom` creates an empty data-step folder. |
| `draft-key` | Prints the SHA-256 cache key of every input `generate` reads for the same flags. |
| `check` | Offline CI gate: verifies generated files, markers, served modules, OpenAPI docs, and snapshot seals. |
| `migrate` | Applies pending migrations in order, records them in the ledger, and verifies zero catalog drift; `--ready line` or `--ready file:<path>` holds it, its offline work done, until a line on standard input or the file exists, so it takes its locks at the operator's go. |
| `drift` | Read-only check comparing the live database catalog against `snapshot.json`. |
| `vacuum-analyze` | VACUUMs and ANALYZEs every table of the installation as the migration identity, an immutable relation's rows frozen, each with its size stated unknown where it counted 0 rows: a load runs it once each phase's rows have committed. |
| `reindex` | Rebuilds every index of the installation's tables as the migration identity, one `REINDEX TABLE` per table, packing the B-trees a bulk load's concurrent writers left half full: a load runs it once, after its last phase and before `vacuum-analyze`, with no other session connected. |
| `names` | Maps each hashed PostgreSQL identifier back to its declared meaning. |
| `roles` | Lists the installation's PostgreSQL roles in the cluster. |
| `uninstall` | Drops one installation's schemas (and all data) plus its PostgreSQL roles: `--installation <key>` names it where the migrations directory commits several. |

`generate` never guesses renames or silently drops data: declare them explicitly (`--rename Post.body=Post.text`,
`--drop Post.legacy`), declare referenced columns rewritten by custom data steps (`--writes`), and fill any
`-- grizzle: placeholder` markers before committing. Exit codes: `0` ok, `1` refused, `2` usage error, `130`
interrupted. See [docs/operations.md "Migrations"](docs/operations.md#migrations).

### Configuration and transports

`g.defineConfig` takes five required settings and no others: `installations` (each installation under its key,
`[a-z][a-z0-9]*`, a lazy import of `{ schema, logins }`; every level installs as `<key>_<level>`, its internals in
`__grizzle_<key>`, its history in `migrations/<key>/`),
`migrations` (directory path), `rolePrefixBytes` (max bytes of any deployment's role prefix, `0` when every one is at
its stems), `planAdvice` (`"pinned"` where the database loads pg_plan_advice, `"absent"` where its host offers no such
library; see [docs/operations.md "Plan advice"](docs/operations.md#plan-advice)), and `connection` (Effect yielding the owner's `driver`, `database`, `roleSpace`, `role` and `transport`,
which holds its credential, executed only by connecting commands).

Both `connection` and `gRuntime.DbLayer.make` accept three transports, and state their installation's `roleSpace`:
`{ kind: "stems" }` for one alone on its cluster, or `{ kind: "prefixed", prefix }` to isolate several installations
on one cluster:

| `transport.kind` | Fields | Credential |
| --- | --- | --- |
| `directTls` | `host`, `port`, `open`, `ca`, `servername`, `credential`, `routing` | `credential: { kind: "password", password: (role) => Effect<Redacted, CredentialFailure> }` or `{ kind: "bearer", token }` for SASL `OAUTHBEARER` (`oauth`) |
| `unixSocket` | `directory`, `port` | None (`pg_hba.conf` `peer` auth over local Unix socket; any password prompt is refused) |
| `webSocket` | `url` (`wss:`), `open` | None (far-end origin authenticates the upgrade and splices binary frames to the local socket) |

A `directTls` transport's `routing` states how the startup packet names the role grizzle signs in as: `{ kind: "direct"
}`, the role itself; or `{ kind: "branch", branch }`, `<role>.<branch>`, for PlanetScale's PostgreSQL, whose router
picks the branch by that suffix and strips it, so the server signs the session in as the role (`branch` is the branch
id, lowercase ASCII letters and digits). Every name grizzle compares with the server's, and the one `password` is
called with, is the role's own.

`gRuntime.DbLayer.make` also takes `login` (the generated `served/<login>.ts` module), `pool`, and `verify`, exactly when
a served role declares a token context: no setting of a login whose roles declare none. A pool's size is no number of
yours: the served file carries the login's `connections`, and the layer derives its pool from it. `{ kind: "kept",
instances }` is one of `instances` processes that hold the login's sessions at once (an EC2 service's replicas, a
loader's processes), each pool at most ⌊connections ÷ instances⌋, refused when `instances` exceeds `connections`;
`{ kind: "closing", attach }`, for platforms that freeze idle functions such as Vercel Fluid compute, which state no
most instances, holds one session per instance, so the login's `connections` is the most instances it serves at once.

### Logins, connecting and RDS IAM

A login is one PostgreSQL role and connection pool serving one or more roles. Split trust boundaries by login so a web
service credential cannot act as an indexer or background worker:

```ts
/** A search indexer reads every post; it writes nothing. */
export const Indexer = g.login(
	Blog,
	"indexer",
	[g.role(Blog, "crawler", g.wholeEntriesOf(Blog), { writes: {}, contexts: [], scope: {} })],
	{ connections: 2, sla: { millis: 30_000 }, workload: [] }
)
```

Because a credential's `password` (and a bearer's `token`) receive the PostgreSQL role name on every new connection, rotated credentials and
per-role RDS IAM tokens work without restarting or duplicating connection configs:

```ts
import IndexerServed from "./migrations/blog/served/indexer.ts"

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
```

For processes on the database host, `unixSocket` authenticates via kernel `peer` identity with no certificate or password:

```ts
/** A job on the database's machine signs in over its Unix socket, as the account it runs as. */
export const LocalIndexerLayer = gRuntime.DbLayer.make({
	driver: pgDriver,
	transport: { kind: "unixSocket", directory: "/run/postgresql", port: 5432 },
	database: "app",
	roleSpace: { kind: "stems" },
	login: IndexerServed,
	pool: { kind: "kept", instances: 1 }
})
```

For runtimes without raw TCP sockets (such as Cloudflare Workers), `webSocket` tunnels over a `wss:` endpoint that
authenticates the caller and splices bytes to PostgreSQL's Unix socket:

```ts
/** A Worker connects over a WebSocket whose far end admits it and splices it to the server's socket. */
export const EdgeIndexerLayer = gRuntime.DbLayer.make({
	driver: pgDriver,
	transport: { kind: "webSocket", url: "wss://db.example.com/", open: (url) => new WebSocket(url) },
	database: "app",
	roleSpace: { kind: "stems" },
	login: IndexerServed,
	pool: { kind: "kept", instances: 1 }
})
```

See [docs/operations.md "Deploying"](docs/operations.md#deploying) for `pg_hba.conf` / `pg_ident.conf` examples, OAuth
bearer setup, idle-session reaping, and lock-table sizing.

## Design choices and coming from Drizzle

grizzle is intentionally opinionated ([docs/limits.md](docs/limits.md)):

- **PostgreSQL 19 only, owned end to end.** Existing unmanaged schemas, nullable columns, outer joins, raw runtime SQL,
  and PgBouncer are out of scope.
- **Explicit costs.** No silent key hashing (keys stay within PostgreSQL's 2,704-byte B-tree limit or declare an
  explicit `g.sha256` digest), no auto-increment or minted IDs, no hidden retries, and no implicit timeouts.
- **Deterministic snapshot migrations.** A format upgrade is crossed, never purged: `grizzle generate` steps the
  committed snapshot through its declared crossing and drafts the migration that carries the data, and no other command
  reads another format. Migrations take an exclusive ledger lock and are
  downtime (`stale` errors until the new served files deploy).

| Drizzle | grizzle |
| --- | --- |
| `pgTable("posts", { ... })` | `g.relation("Post", { ... }, ["org", "slug"])` |
| `serial()`, `uuid().defaultRandom()` | natural keys, `g.instant`, `g.sha256`, `g.place` |
| `.references(() => posts.id)` | `g.contained(g.on(Comment, "org", "post"), g.on(Post, "org", "slug"))` |
| `check("name", sql\`...\`)` | `g.check("Name", Post, (p) => ...)`, typed domains, `g.counted` + `g.fold` |
| `db.select().from(posts).where(...)` | `g.query(Blog).rule((r) => r.match(Post, ...).where(...).find(...))` |
| `db.transaction(async (tx) => ...)` | `g.ChangeSet`: 1–2 pipelined flights, lock-ordered `READ COMMITTED` |
| `pgPolicy(...)` | `g.role` with `contexts`, `attested`, `scope`, and security-barrier views |
| `drizzle-kit generate`, `migrate` | `grizzle generate`, `check`, `migrate`, `drift` |

## Workspace, testing and documentation

The repository is a pnpm workspace:

- `packages/text` (`@bjornpagen/grizzle-text`) — dependency-free, browser-safe UTF-8, framing, SHA-256/HMAC, and regex engine.
- `packages/engine` (`@bjornpagen/grizzle-engine`) — pure, synchronous compiler: DSL, checker, borrow/plan/index analyses, SQL printer, and migration planner.
- `packages/openapi` (`@bjornpagen/grizzle-openapi`) — OpenAPI 3.2 writer and browser-safe `x-grizzle-wire` reader.
- `packages/grizzle` (`@bjornpagen/grizzle`) — Effect runtime, pool, `LiveSource`, HTTP/SSE server, typed browser client, and CLI.
- `packages/cli-generator` (`@bjornpagen/grizzle-cli-generator`) — generates standalone Effect CLIs from OpenAPI 3.0–3.2 documents (including grizzle login docs).
- `packages/pg` (`@bjornpagen/grizzle-pg`) — pinned unpatched PostgreSQL 19.0 + pgvector build helpers.

### Testing

- **Per change:** `pnpm types`, `pnpm lint`, `pnpm format`, `pnpm dead-code`, and targeted properties
  (`node_modules/.bin/toolchain-test run <paths>`).
- **Full suites:** `node_modules/.bin/toolchain-test run test/unit test/types` (unit + types), `node_modules/.bin/toolchain-test run test/pg test/schedules`
  (PostgreSQL 19 + concurrency schedules), and `scripts/release.sh` (both tiers under the release seed).

Every `ts` block in this README is mirrored in `test/types/examples/fixtures/` and typechecked (including as a standalone
submodule consumer), and every `sql` block is verified against `grizzle generate`.

### Learn more

- [CONTRIBUTING.md](CONTRIBUTING.md) — workspace architecture, development environment, code rules, and testing doctrine.
- [docs/schema.md](docs/schema.md) — types, natural keys, rules, families, units, derived tables, records, functions, levels, and fragments.
- [docs/reads-and-writes.md](docs/reads-and-writes.md) — queries, search (vector, full-text, hybrid), live watching, paging, clock bindings, writes, instants, and places.
- [docs/access.md](docs/access.md) — roles, contexts, attestations, scopes, security model, direct SQL, and login CLIs.
- [docs/errors-and-concurrency.md](docs/errors-and-concurrency.md) — `CallError`, `OpenError`, witnesses, `READ COMMITTED` borrow proofs, and `race`.
- [docs/operations.md](docs/operations.md) — server requirements, `pg_plan_advice`, migrations, transports, deployment, and PostgreSQL known issues.
- [docs/limits.md](docs/limits.md) — scope, value/regex bounds, keys and index planning, and wire limits.
- [docs/open-work.md](docs/open-work.md) — known engine limitations and open engineering items.
- [packages/cli-generator/README.md](packages/cli-generator/README.md) — generating standalone Effect CLIs from login OpenAPI documents.
- [packages/grizzle/skills/grizzle/SKILL.md](packages/grizzle/skills/grizzle/SKILL.md) — agent guide to the migration loop, refusals, and fixes.

## License

0BSD (`packages/cli-generator` is MIT)
