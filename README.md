# grizzle

grizzle is a TypeScript library for building applications on PostgreSQL 19. You declare your tables, the rules your
data must keep, who may read and change what, and every query and write your app runs. `grizzle generate` compiles all
of it into plain SQL migrations you review and commit: tables, keys, references, checks, roles, grants, views and
row-level security policies, and the indexes your queries need. It also writes, for each login, a file of compiled
programs that your app serves. Queries return exactly typed rows, writes return outcomes you match on, and the rules
hold for every writer, because PostgreSQL enforces them.

- **Rules live in the database.** Keys, references, no-overlap constraints, running totals and checks become
  constraints, so a script, a second service and your app all meet the same rules.
- **Programs are compiled ahead of time.** Every query and write is checked against the schema when you run
  `grizzle generate` and gets the index it needs. You never write `CREATE INDEX`.
- **No surprises in the types.** A field's type is the set of values it may hold, a query's rows are typed from what it
  finds, and a mistake the schema can see is a type error in your editor.

## Requirements

- **PostgreSQL 19, with `pg_plan_advice` loaded in every session.** A superuser runs
  `ALTER DATABASE <database> SET session_preload_libraries = 'pg_plan_advice'` once, or sets
  `shared_preload_libraries = 'pg_plan_advice'` on the server. grizzle carries each statement's plan to PostgreSQL as
  plan advice, and `grizzle migrate` refuses a session that has not loaded it.
- **Server settings `grizzle migrate` checks before it runs anything.** `block_size` 8192, PostgreSQL's default,
  fixed when the server is built, from which grizzle derives the bound of every key and row it admits;
  `max_stack_depth` at least 2MB, its default; `wal_level` `replica`, its default, or `logical`, never `minimal`, where
  an installation has a live source; and a lock table, sized by `max_locks_per_transaction`, that holds what a
  migration's one transaction locks.
- **A UTF8 database with the builtin `C.UTF-8` locale**, on a host that has the `C.UTF-8` operating-system locale.
  `btree_gist` must be available; pgvector 0.8.7 is needed only for vector fields.
- **A migration role** that owns the database, has `CREATEROLE` and holds `pg_signal_backend`; it needs no superuser.
  The first migration creates one PostgreSQL role per login and per role.
- **A direct connection over TLS**, verified against your CA and the server's name: the only way grizzle connects over
  the network. PgBouncer is not supported. A program on the server's own machine may connect over its Unix socket
  instead, with no TLS and no password; a runtime that opens no socket of its own (a Cloudflare Worker) over a `wss:`
  WebSocket whose far end admits it and splices it to the server's socket, with no password either.
- **Node 26 or later**, with `effect` 4.1.2 or a later 4.x and `pg` (node-postgres) 8.23.1 or a later 8.x, one copy
  of each beside grizzle.

[docs/operations.md "Requirements in full"](docs/operations.md#requirements-in-full) has the detail of each.

## Install

grizzle is taken as a git submodule, pinned by commit, and four of its packages join your pnpm workspace. Node runs
their TypeScript source directly, by type stripping, so there is no build step: Node strips types only outside
`node_modules`, and a workspace package's real path is in `vendor/grizzle`.

```sh
git submodule add -b main https://github.com/bjornpagen/grizzle.git vendor/grizzle
```

Your `pnpm-workspace.yaml` lists the four packages, and a `catalog` of the dependencies they take by `catalog:`, at
the versions `vendor/grizzle/pnpm-workspace.yaml` pins:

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

Your `package.json` depends on grizzle beside `effect` and `pg`, and `pnpm install` links the `grizzle` command:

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

Your tsconfig typechecks grizzle's source as part of your program, so it needs `allowImportingTsExtensions`, since
grizzle's modules import each other by their `.ts` paths, and `moduleResolution` `nodenext` or `bundler`, which read
the packages' `exports` and `imports`. Node runs the source, so TypeScript emits nothing:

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

Each entry is imported whole, under one name: `import * as g from "@bjornpagen/grizzle"`, and each subpath as `g` and
its name. So every grizzle name in your code reads off its entry: `g.relation`, `gRuntime.Db`.

| Import | As | What it holds |
| --- | --- | --- |
| `@bjornpagen/grizzle` | `g` | Everything a schema, its logins and its workloads are written with, `defineConfig` and `CredentialError`. It loads no compiler. |
| `@bjornpagen/grizzle/runtime` | `gRuntime` | What a running app loads: `DbLayer`, `Db`, `LiveSource`, `roleNameOf`, every runtime error, and `servedLogin`, which a served module calls. It loads no compiler and no schema. |
| `@bjornpagen/grizzle/domain` | `gDomain` | `schemaOf`, the Effect Schema that decodes a field's values from outside, and `digestOf`, a variant's digest computed on the host. |
| `@bjornpagen/grizzle/client` | `gClient` | A login's programs over HTTP, for a browser or any runtime with `fetch`: `clientOf`, `handlerClient`. |
| `@bjornpagen/grizzle/http` | `gHttp` | A login's programs served over HTTP: `httpHandler`, `nodeListener`, `httpRoutes`. |
| `@bjornpagen/grizzle/compile` | `gCompile` | Compiles for your tests, on the host, with no SQL sent: `insertPreview`, `rowEvaluator`, `lawsOf`, `compileServed`, `indexesOf` and their kin. |
| `@bjornpagen/grizzle/dynamic` | `gDynamic` | Relations and rosters whose names are known only at run time. |
| `@bjornpagen/grizzle/locks` | `gLocks` | `migrationLocks`: the locks a migration holds, to size a test cluster's `max_locks_per_transaction`. |

## Quick start

A blog where each organization's members read their organization's posts and write their own. Everything below is
checked code: this README's examples are compiled by grizzle's own test suite.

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

`g.str.regex` types a text by a pattern, which PostgreSQL checks on every write. `g.closed.ordered` declares a fixed,
ordered list of values. `Post` is keyed by `["org", "slug"]`: a post is identified by what it is, so there is no `id`
column.

### 2. Who can do what

```ts
/** Who is calling: the verified claims of their session token (Clerk's, here). */
export const Session = g.context("Session", { sub: UserId })
export const Org = g.context("Org", { id: OrgId }, { claim: "o" })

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
	{ insert: ["MyPost"], contexts: [Session, Org] }
)
```

`g.context` declares what a caller's verified token says: `Session` its `sub`, and `Org` the `id` in its nested object
`o`. A role sees the schema through the entries you give it. `Member` reads `Post` as its organization's posts, and
writes through `MyPost`, whose `org` and `author` come from the caller's token, so a member can't write a post into
another organization or under another user's name.

### 3. The programs your app runs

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
	workload: [g.workload(Member, { feed: g.answered(feed), write })]
})
```

`feed`'s rows are `{ slug, author, title }`, each a `string`, and `status` is `"draft" | "published"` everywhere it is
read or written. `g.answered` marks a read answered once per call and never watched, so a login whose reads are all
answered needs no live source; a read without it can also be watched live, which needs the installation's live source.
Writing through `Post`, which `Member` only reads, doesn't compile:

```ts
// @ts-expect-error -- refusal: a ChangeSet writes only the ordinary relations of its schema and the world relations its role writes
g.ChangeSet.empty(Member).insert(OrgPost, [])
```

### 4. The config

`grizzle.config.ts`, beside your `package.json`:

```ts
import net from "node:net"
import * as g from "@bjornpagen/grizzle"
import { Config, Effect } from "effect"
import pgDriver from "pg"
import { caPem } from "./certs.ts"

export default g.defineConfig({
	/** The module of the schemas and logins, imported only by a command that compiles them. */
	installations: () => import("./src/installations.ts"),
	migrations: "migrations",
	rolePrefixBytes: 0,
	/** Where `grizzle migrate` connects, as the role that owns the schema. */
	connection: Effect.sync(() => ({
		driver: pgDriver,
		transport: {
			kind: "directTls",
			host: "db.internal",
			port: 5432,
			open: () => new net.Socket(),
			ca: caPem,
			servername: "db.internal"
		},
		database: "app",
		role: "app_owner",
		password: () =>
			Config.Redacted("MIGRATION_PASSWORD").pipe(
				Effect.mapError((cause) => new g.CredentialError({ cause }))
			)
	}))
})
```

`./src/installations.ts` exports the schemas and the logins:

```ts
import { Blog, Web } from "./schema.ts"

export const schemas = [Blog] as const
export const logins = [Web] as const
```

`generate`, `check` and `draft-key` import it; `migrate`, `drift`, `roles`, `uninstall` and `names` read only the
committed migrations directory, so they load no schema. Keep the config file free of static imports of your schemas:
`./certs.ts` exports your database's CA bundle as a string, and imports nothing of the schemas. Only `grizzle migrate`,
`grizzle drift`, `grizzle roles` and `grizzle uninstall` run `connection`, an Effect run under the command line's
`FileSystem` and `Path`, so `generate` and `check` run in CI with no database in reach. Every setting is required, and
there are no others ([Configuration](#configuration)).

The migrations directory holds a directory for exactly the configured installations. To remove an installation, run
`grizzle uninstall` where it is installed and delete its directory; editing the config alone leaves the directory,
which `grizzle check` refuses. A schema given a new name in code is a new installation: run `grizzle generate`, decide
the old one's data loss in its folder, delete the old directory, then `grizzle check` and `grizzle migrate`, which
refuses a directory another installation's chain records as abandoned.

### 5. Generate, review, migrate

```sh
pnpm exec grizzle generate grizzle.config.ts
pnpm exec grizzle check grizzle.config.ts
pnpm exec grizzle migrate grizzle.config.ts
```

`generate` writes `migrations/blog/19700101000000_init/`, its numbered SQL files and their `meta.json`, beside
`snapshot.json` and `manifest.json`, the committed snapshot; `served/web.json`, the web login's compiled programs;
`served/web.ts`, the module the app imports them by; and `openapi/web.json`, the login's OpenAPI document. Read the
SQL, edit it if you need to, and commit it all. Here is the start of `02-structure.sql`:

```sql
CREATE TABLE "blog"."post" (
  "org" "blog"."__text_e7ayr247kk" NOT NULL,
  "slug" "blog"."__text_t4rwovzmqj" NOT NULL,
  "author" "blog"."__text_zzj77fcksi" NOT NULL,
  "title" "blog"."__text_ucvpb5bhvu" NOT NULL,
  "body" "pg_catalog"."text" COLLATE "pg_catalog"."pg_c_utf8" NOT NULL,
  "status" "blog"."status" NOT NULL,
  CONSTRAINT "__post_pk_dyy23qj6j2" PRIMARY KEY ("org", "slug")
);
```

Each pattern is a domain, so the database refuses a bad slug however it is written. The hashed names are grizzle's;
`grizzle names grizzle.config.ts` says what each one is. `check` fails in CI when someone changes the schema and
forgets to generate; `migrate` applies what is pending, then compares the database with `snapshot.json`.

The first migration creates the web login's PostgreSQL role, `blog__web`, without a password, and the member role it
serves, `blog__member`, which no one logs in as; `grizzle roles grizzle.config.ts` lists them, and
`gRuntime.roleNameOf` computes each in code. Set a password on `blog__web` as the owner, or grant it `rds_iam`
([Logins](#logins-connecting-and-rds-iam)).

### 6. A route handler

In `app/posts/route.ts`:

```ts
import net from "node:net"
import * as g from "@bjornpagen/grizzle"
import * as gRuntime from "@bjornpagen/grizzle/runtime"
import { verifyToken } from "@clerk/backend"
import { Config, Effect, ManagedRuntime } from "effect"
import pgDriver from "pg"
import { caPem, clerkJwtKey } from "../../certs.ts"
import WebServed from "../../migrations/blog/served/web.ts"

const connection = {
	driver: pgDriver,
	transport: {
		kind: "directTls",
		host: "db.internal",
		port: 5432,
		open: () => new net.Socket(),
		ca: caPem,
		servername: "db.internal"
	},
	database: "app"
} as const

/** One pool for the web login, built once per process. */
const web = ManagedRuntime.make(
	gRuntime.DbLayer.make({
		...connection,
		login: WebServed,
		password: () =>
			Config.Redacted("WEB_DB_PASSWORD").pipe(
				Effect.mapError((cause) => new g.CredentialError({ cause }))
			),
		pool: { max: 10 },
		verify: (token) =>
			Effect.tryPromise({
				try: () => verifyToken(token, { jwtKey: clerkJwtKey }),
				catch: (cause) => new gRuntime.TokenRefused({ cause })
			})
	})
)

const bearer = (request: Request) =>
	/^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1]

/** GET /posts: the caller's organization's published posts. */
export const GET = (request: Request) =>
	web.runPromise(
		Effect.gen(function* () {
			const token = bearer(request)
			if (token === undefined) {
				return new Response(null, { status: 401 })
			}
			const db = yield* gRuntime.Db.open(WebServed.roles.member, { token })
			const posts = yield* db.workload.feed.once({ params: {}, facts: {} })
			return Response.json(posts)
		})
	)
```

The app imports the web login's served module, `served/web.ts`, which `grizzle generate` writes beside its served
file. It types the file as the configuration's login of its name, importing the configuration as a type alone, so no
schema code runs in production; Node runs it as it is. It imports the served file by a specifier its login's name
computes, which TypeScript resolves no module for, so no program that holds it parses the file's JSON.
`gRuntime.Db.open` verifies the token and opens a handle for one role; `db.workload` holds the programs the login
serves that role.

## The command line

```text
grizzle generate <config> [--name <name>] [--schema <schema>] [--rename <old>=<new>]... [--drop <old>]...
                 [--writes <Relation>(<field>, ...)]... [--phases]
grizzle generate <config> --custom --name <name> [--schema <schema>] [--phases]
grizzle draft-key <config> [generate's options]
grizzle check <config> [--phases]
grizzle migrate <config>
grizzle drift <config>
grizzle names <config>
grizzle roles <config>
grizzle uninstall <config>
```

| Command | What it does |
| --- | --- |
| `generate` | Drafts the next migration from the schemas' changes against the committed snapshot, never the live database; `--custom` makes an empty folder for data steps. |
| `draft-key` | Prints the key of the draft `generate` makes with the same options: the SHA-256 of every input it reads. |
| `check` | Offline: is everything generated, every marker resolved, and nothing edited that may not be? |
| `migrate` | Applies the pending migrations, then checks the database against the snapshot as `drift` does. |
| `drift` | Does the database match the snapshot? It applies nothing. |
| `names` | Each hashed object's PostgreSQL name and what it is. |
| `roles` | The installation's PostgreSQL roles in the cluster. |
| `uninstall` | Drops the installation's schemas, with every row they hold, and its roles. |

`<config>` is absolute or relative to the directory grizzle runs in. Only `migrate`, `drift`, `roles` and
`uninstall` connect, with the config's `connection`. Options are `--flag value` or `--flag=value`, anywhere after the
command, and only `generate` and `draft-key` take any but `--phases`, which reports each phase's time and memory on
stderr. `--name` is lowercase words joined by `_` or `-`; without it a drafted folder is named after its change.
`--schema` picks one configured schema, accepted only when the config lists several and required there with
`--custom`, `--rename`, `--drop` or `--writes`. `--rename` and `--drop` declare the draft's renames and drops, since
`generate` guesses none, and `--writes` the fields of a relation the draft's data steps rewrite in place. `--help`,
`-h` or no argument prints the usage. Exit codes: 0 ok, 1 refused, 2 usage error, 130 interrupted. The loop, every
option and every marker are [docs/operations.md "Migrations"](docs/operations.md#migrations).

## Configuration

`g.defineConfig` takes exactly four settings, each required:

- **`installations`**: a function that imports the module exporting `schemas`, at least one, and `logins`. Only
  `generate`, `check` and `draft-key` call it.
- **`migrations`**: the migrations directory, absolute or relative to the config file's directory.
- **`rolePrefixBytes`**: the bytes of the longest role prefix any installation of the config runs under, `0` where
  roles take no prefix, as a production database's alone on its cluster. Every command refuses a login or role whose
  PostgreSQL role would pass PostgreSQL's 63 bytes under a prefix that long.
- **`connection`**: an Effect yielding where `migrate`, `drift`, `roles` and `uninstall` connect, and as which `role`,
  the one that owns the schemas.

A connection, the config's and each `gRuntime.DbLayer.make`'s alike, names a `driver`, the `pg` you import, a
`database`, a `transport` and its credential:

| `transport.kind` | Takes | Credential |
| --- | --- | --- |
| `directTls` | `host`, `port`, `open` (a new socket), `ca`, `servername` | `password`, a function of the role signed in as returning an Effect of a `Redacted`, or `bearer`, a function of the role returning a token for the server's `oauth` method |
| `unixSocket` | `directory`, `port`: the server's own machine | none: `pg_hba.conf` authenticates the operating-system account, `peer` |
| `webSocket` | `url` (`wss:`), `open`: a runtime that opens no socket | none: the far end admits the caller |

`gRuntime.DbLayer.make` takes the login's served module as `login`, a `pool` (`{ max }`, or `{ max, attach }` on a
platform that freezes idle functions), and `verify`, which turns a session token into its claims, required where one
of the login's roles reads the token. Both take an optional `rolePrefix`, for two installations on one cluster. See
[Logins, connecting and RDS IAM](#logins-connecting-and-rds-iam).

## Core concepts

- **Fields** are sets of values: `g.int8`, `g.natural`, `g.str.regex(...)`, `g.closedId(...)`, `g.range(...)`,
  `g.domain(...)`, `g.variant(...)` and the rest, named as PostgreSQL's types are. PostgreSQL holds every row to them.
  ([docs/schema.md](docs/schema.md#tables-and-types))
- **Relations** are tables keyed by what identifies a row; grizzle never mints an id. A relation is closed, its rows
  only inserted, unless `g.mutable` opens it inside a `g.unit`. ([Identity](docs/schema.md#identity-natural-keys))
- **Rules** are laws every writer meets: `g.key`, `g.contained` (a reference), `g.check`, and `g.counted` and
  `g.fold`, the counts and totals grizzle keeps. Each becomes a constraint or a kept column. ([Rules](docs/schema.md#rules))
- **Schemas** gather relations and rules. `g.schema.extend` builds a level over other schemas; each level installs in
  its own PostgreSQL schema, and each configured schema is an installation. ([Levels](docs/schema.md#levels))
- **Queries** are rules over relations, `g.query(schema).rule((r) => r.match(...).where(...).find(...))`, with
  aggregates, `.attach`, `.recursive`, `.orderBy` and `.take`. **ChangeSets** are writes, `g.ChangeSet.empty(schema)`
  and its `insert`, `put` and `delete`, each call one transaction judged whole. ([docs/reads-and-writes.md](docs/reads-and-writes.md))
- **Roles** see a schema through the entries you give them, with `contexts`, what the caller's token says, and
  `scope`, the units it binds. **Logins** are the PostgreSQL roles your app connects as, each serving roles and a
  `g.workload` of named programs per role. ([docs/access.md](docs/access.md))
- **Served files**: `grizzle generate` compiles each login's workloads into `served/<login>.json` and the module
  `served/<login>.ts` your app passes to `gRuntime.DbLayer.make`.

## Cookbook

Each recipe is a problem, the code, and what you get. Imports are left out: `g` is `@bjornpagen/grizzle`, `gRuntime`
`@bjornpagen/grizzle/runtime` and `gCompile` `@bjornpagen/grizzle/compile`. The recipes reuse the quick start's
`UserId`, `OrgId`, `Slug` and `Title`.

### Every organization sees only its own rows

```ts
const ProjectKey = g.str.regex("^[A-Z]{2,8}$")

export const Task = g.relation(
	"Task",
	{ org: OrgId, project: ProjectKey, number: g.natural, title: Title, done: g.bool },
	["org", "project", "number"]
)
export const Tracker = g.schema("Tracker", [Task], [g.unit("Org", { org: OrgId }), g.mutable(Task)])

/** The organization the caller's token names. */
const callersOrg = g.query(Tracker).rule((r) => {
	const { id } = g.v(Org, "org")
	return r.match(Org, { id }).find({ org: id })
})

export const Teammate = g.role(Tracker, "teammate", g.wholeEntriesOf(Tracker), {
	write: ["Task"],
	contexts: [Org],
	scope: [callersOrg]
})

/** A project's open tasks. No organization in sight: the role's scope supplies it. */
export const openTasks = g.query(Tracker).rule((r) => {
	const { project, number, title } = g.v(Task, "task")
	return r
		.match(Task, { project, number, title, done: false })
		.where(r.eq(project, r.param("project", ProjectKey)))
		.find({ number, title })
})
```

`g.unit("Org", { org: OrgId })` says every table keyed by `org` first belongs to an organization. The role's `scope`
binds the caller's organization from their token, so `openTasks` reads only the caller's tasks without naming an
organization, and a write of another organization's rows is refused as `outsideWorld` before anything is stored.
The scope holds what the role's programs mean; the login's password is the boundary, so it stays on your server.

```ts
import TrackerServed from "./migrations/tracker/served/tracker.ts"

/** The caller's token names their organization; every read and write is held to it. */
export const projectTasks = (token: string, project: string) =>
	Effect.gen(function* () {
		const db = yield* gRuntime.Db.open(TrackerServed.roles.teammate, { token })
		return yield* db.workload.openTasks.once({ params: { project }, facts: {} })
	})
```

A role that reads the token can't be opened without one:

```ts
export const tokenless =
	// @ts-expect-error -- refused: Db.open of a role that reads the token takes the token
	gRuntime.Db.open(TrackerServed.roles.teammate, {})
```

### Top N per group, with exact types

```ts
const microsKey = Symbol("Micros")
const millisKey = Symbol("Millis")
/** Millionths of a dollar, never negative; milliseconds since the epoch. */
const Micros = g.domain<typeof microsKey>()("Micros", g.int8, (m) => g.Logic.ge(m, 0n))
const Millis = g.domain<typeof millisKey>()("Millis", g.int8)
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

Its rows are typed exactly, nested array included, as `g.HeadOf<typeof topModels>`:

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

A count is a `bigint` and a sum a `Numeric`, so no total ever loses precision. `g.domain` makes `Micros` a type of its
own: a plain `2_500_000n` doesn't typecheck where a `Micros` is expected.

A sum over a join can count a row twice, so grizzle refuses an aggregate whose rule doesn't bind the key of what it
matches:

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

Bind `id` in the match, as `topModels` does, and it compiles.

### A tree of any depth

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
				.where(r.eq(id, r.param("root", FolderId)))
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
	const tree = subtree.bind({ root: r.param("root", FolderId) })
	const { folder } = g.v(tree, "tree")
	const { name, bytes } = g.v(File, "file")
	return r
		.match(tree, { folder })
		.match(File, { folder, name, bytes })
		.find({ folder, bytes: r.sum(bytes) })
})
```

`folderSizes` takes `{ root: string }` and returns `{ folder: string; bytes: Numeric }` rows: one recursive query and
one aggregate, in a single statement.

### No double booking

```ts
const minuteKey = Symbol("Minute")
/** Minutes since the epoch. */
const Minute = g.domain<typeof minuteKey>()("Minute", g.int8)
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

A key over a `g.range` is a no-overlap key, and a reference from a range must be covered by the ranges it references.
grizzle writes both as PostgreSQL 19's temporal constraints:

```sql
  CONSTRAINT "__booking_pk_tzyi2pgieq" PRIMARY KEY ("room", "during" WITHOUT OVERLAPS),
ALTER TABLE "rooms"."booking" ADD CONSTRAINT "__booking_fk_room_during_254p6ghcbd" FOREIGN KEY ("room", PERIOD "during") REFERENCES "rooms"."opening" ("room", PERIOD "hours") MATCH SIMPLE DEFERRABLE INITIALLY DEFERRED;
```

Two requests booking overlapping minutes can't both commit, and no booking can land outside opening hours.

### A budget no burst can overdraw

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
		g.check("WithinGrant", Grant, (g1) => g1.le(g1.spent, g1.amount)),
		g.unit("Grant", { id: PaymentId }),
		g.mutable(Grant)
	]
)

export const charge = g.ChangeSet.empty(Credits).insert(Debit, [])
```

`debits` counts a grant's debits and `spent` sums their amounts. grizzle keeps both: a debit's insert updates its
grant in the same transaction, so two debits of one grant take turns, and the one that would pass `amount` is refused
by `WithinGrant`. The caller never writes `spent`, and no burst of requests can overdraw.

### Books that always balance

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
		g.check("Balanced", Entry, (e) => e.eq(e.total, 0n))
	]
)

export const record = g.ChangeSet.empty(Books).insert(Entry, []).insert(Posting, [])
```

An entry's postings always sum to zero. The database keeps each entry's `total`, and the rule is a plain `CHECK`:

```sql
  "total" bigint NOT NULL,
  CONSTRAINT "balanced" CHECK (("total" = 0::bigint) IS TRUE),
```

`record` inserts an entry and its postings in one call; a call whose postings don't balance is refused, naming
`Balanced`, and stores nothing.

### States that carry their own data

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
	[InvoiceStatus, Invoice],
	[g.unit("Invoice", { id: InvoiceId }), g.mutable(Invoice)]
)

export const invoice = g.query(Invoices).rule((r) => {
	const { id, state } = g.v(Invoice, "invoice")
	return r
		.match(Invoice, { id, state })
		.where(r.eq(id, r.param("id", InvoiceId)))
		.find({ id, state })
})

/** Pay an open invoice: its state becomes `paid`, carrying the charge. */
export const pay = g.ChangeSet.empty(Invoices).put(
	Invoice,
	g.query(Invoices).rule((r) => {
		const { org } = g.v(Invoice, "invoice")
		return r.match(Invoice, { id: r.param("invoice", InvoiceId), org, status: "open" }).find({
			id: r.param("invoice", InvoiceId),
			org,
			state: InvoiceState.make("paid", { charge: r.param("charge", ChargeId) })
		})
	})
)
```

`invoice`'s `state` is a tagged union, `{ tag: "open" } | { tag: "paid"; charge: string } | { tag: "void"; reason: string }`,
and a paid invoice without a charge can't be stored. `status`, generated from the state, is what you filter and index
by. The states have no order, so ordering by them doesn't compile:

```ts
g.query(Invoices)
	.rule((r) => {
		const { id, status } = g.v(Invoice, "invoice")
		return r.match(Invoice, { id, status }).find({ id, status })
	})
	// @ts-expect-error -- refusal: a closed id of a closed.unordered roster has no order: declare its roster closed.ordered to compare or order by its handles
	.orderBy(["status", "asc"])
```

### Natural keys, no minted ids

grizzle never mints an id. A row is keyed by what identifies it: its parent's key and its own name, another system's
id, a digest of its content, or the instant the database stamped it.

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
	g.query(Auth).rule((r) => r.find({ user: r.param("user", UserId) }))
)
```

`at` is a `g.instant` the database stamps when the row is inserted, increasing for each user in commit order.
`digest` is a `Sha256`, the raw 32 bytes, so the secret itself is never stored, and `g.key(g.on(ApiKey, "digest"))`
makes it unique across organizations.

### Closed relations: facts you only add

A relation is closed unless you say otherwise: its rows are inserted, never updated or deleted, and the role that writes
it gets `INSERT` but no `UPDATE` or `DELETE`. Record a change as a new fact and derive the current state. Open a
relation with `g.mutable`, inside the unit its key leads with.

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
		g.unit("Cart", { cart: UserId }),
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

Deleting an order doesn't compile:

```ts
// @ts-expect-error -- refusal: a delete of a closed relation: its facts are inserted, never changed or deleted; declare it mutable inside a unit, or record the change as an inserted fact
g.ChangeSet.empty(Shop).delete(Order, [])
```

### A usage page: windows and a rollup

```ts
/** A workspace's calls, newest first. */
export const callLog = g
	.query(Usage)
	.rule((r) => {
		const { id, model, at, cost } = g.v(Call, "call")
		return r
			.match(Call, { id, workspace: r.param("workspace", Workspace), model, at, cost })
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
		.match(ModelSpend, { workspace: r.param("workspace", Workspace), model, calls, spend })
		.find({ model, calls, spend })
})

export const Analyst = g.role(Reporting, "analyst", g.wholeEntriesOf(Reporting))
export const UsageApi = g.login(Reporting, "usage_api", [Analyst], {
	workload: [
		g.workload(Analyst, {
			callLog: g.answered(g.paged(callLog)),
			topModels: g.answered(topModels),
			spendByModel: g.answered(spendByModel)
		})
	]
})
```

`g.paged` serves the log a window at a time. `ModelSpend` is a derived relation: a query you read like a table, always
equal to its definition. The index the log needs comes from the workload; nobody wrote it:

```sql
CREATE INDEX "__call_ix_workspace_at_id_txjpwdbrfr" ON "usage"."call" USING btree ("workspace", "at", "id" DESC);
```

Paging by key, so each page is one index range:

```ts
import UsageServed from "./migrations/usage/served/usage_api.ts"

/** The first 50 calls, then the 50 after the last one shown. */
export const calls = (workspace: string) =>
	Effect.gen(function* () {
		const db = yield* gRuntime.Db.open(UsageServed.roles.analyst, {})
		const first = yield* db.workload.callLog.once({
			params: { workspace },
			facts: {},
			window: { anchor: { kind: "start" }, size: 50 }
		})
		const last = [...first.entries()].at(-1)
		if (last === undefined) {
			return [...first]
		}
		const next = yield* db.workload.callLog.once({
			params: { workspace },
			facts: {},
			window: { anchor: { kind: "after", key: last.key }, size: 50 }
		})
		return [...first, ...next]
	})
```

### Domains and schemas that build on each other

`Micros` above is a `g.domain`, PostgreSQL's DOMAIN: a type of its own over `int8`, with a check, whose values only the
holder of `microsKey` can make, through `g.mintOf(microsKey)`. Two systems' ids, or cents and micros, never mix.

`gDomain.schemaOf(Micros, microsKey)`, from `@bjornpagen/grizzle/domain`, is the checked mint, an Effect Schema: it
decodes a value from outside, a request's, a step input's or a wire's, and refuses one PostgreSQL would refuse to
store. It takes any field a relation declares, a domain with the keys of its mint and a closed id or a refined text
with none, and derives its checker from the field where it is built, so no generated file holds one.
`gDomain.digestOf(variant)` beside it computes a variant's `digest` of a host value, byte for byte as PostgreSQL does.
Your configuration never imports a file `grizzle generate` writes: one that does is refused (`ConfigReadsGenerated`),
since it would stop loading when that file next changed format.

`g.schema.extend` builds a level over another schema. Each level installs in its own PostgreSQL schema, and a level
references the one below it by plain containment:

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
		.match(Enrollment, { student: r.param("student", UserId), course })
		.match(Course, { slug: course, title })
		.find({ course, title })
})
```

`School` and `Catalog` install together, from one migrations directory; a login can serve either level.

### Logins, connecting and RDS IAM

A login is one PostgreSQL role your app connects as, with its own password and its own pool, serving one or more
roles. Split trust by login: whoever holds the web login's password can act as any member, but never as the indexer.

```ts
/** A search indexer reads every post; it writes nothing. */
export const Indexer = g.login(Blog, "indexer", [g.role(Blog, "crawler", g.wholeEntriesOf(Blog))])
```

The password is a function of the PostgreSQL role grizzle signs in as, returning an Effect that yields a `Redacted`,
called for each new connection: rotated credentials need no restart, and a credential that depends on the role, an
RDS IAM token signed per user or a password held per role, needs no connection per login, so one connection value
serves every login of an installation and its decoder login. A password the same for every role ignores its
argument:

```ts
import IndexerServed from "./migrations/blog/served/indexer.ts"

/** The indexer signs a fresh RDS IAM token, for the role it signs in as, for every connection it opens. */
export const IndexerLayer = gRuntime.DbLayer.make({
	...connection,
	login: IndexerServed,
	pool: { max: 2 },
	password: (role) =>
		Effect.tryPromise({
			try: () =>
				new Signer({
					hostname: "db.internal",
					port: 5432,
					region: "us-east-1",
					username: role
				}).getAuthToken(),
			catch: (cause) => new g.CredentialError({ cause })
		}).pipe(Effect.map(Redacted.make))
})
```

Every network connection, cancel requests included, negotiates TLS directly from its first byte under one policy no
setting weakens: TLS 1.3 alone, the key exchange X25519MLKEM768 alone, the ciphersuites TLS_AES_256_GCM_SHA384 and
TLS_CHACHA20_POLY1305_SHA256 alone, the ALPN protocol `postgresql`, and verify-full against `ca` and `servername`.
The server must be built against OpenSSL 3.5 or later, with `ssl_min_protocol_version`, `ssl_groups` and
`ssl_tls13_ciphers` set to match; a server that cannot meet the policy is refused (`TlsRefused`), naming what it
lacks.

A login that signs in with a short-lived token rather than a password takes `bearer` in place of `password`: a function
of the role returning the token, run once per connection, sent only as a SASL OAUTHBEARER initial response (RFC 7628,
PostgreSQL's `oauth` authentication method) over a connection that passed the policy. A server that offers any other
mechanism is refused (`BearerUnoffered`), and its refusal of the token surfaces as it sent it (`BearerRefused`). On a
platform that freezes an idle function, give the pool `attach`: each idle session closes once idle for its server's
reap window (its `idle_session_timeout` where set and shorter, else its keepalive's), where the server would end it
unseen, and `attach` is handed the driver's pool as it is made, for the platform's hook that keeps the function alive
until they have (Vercel's `attachDatabasePool`, say). The token is fetched as each connection is begun, before its
socket opens, so sign-in never waits for the exchange that mints it.

A program on the database's own machine can leave the network out: the `unixSocket` transport connects to the
server's Unix-domain socket, the file `<directory>/.s.PGSQL.<port>` named by PostgreSQL's `unix_socket_directories`
and `port`. It needs no certificate and sends no SSLRequest, since PostgreSQL offers no TLS on a Unix socket and
nothing crosses a network, and it takes no password: the kernel tells the server which operating-system account is
calling. A password beside a socket is a type error, and a server that asks for one anyway is refused
(`PasswordAsked`), never answered.

```ts
/** A job on the database's machine signs in over its Unix socket, as the account it runs as. */
export const LocalIndexerLayer = gRuntime.DbLayer.make({
	driver: pgDriver,
	transport: { kind: "unixSocket", directory: "/run/postgresql", port: 5432 },
	database: "app",
	login: IndexerServed,
	pool: { max: 2 }
})
```

The server's `pg_hba.conf` authenticates the socket by that account, `peer`, and `pg_ident.conf` maps the account to
the login's role:

```text
# pg_hba.conf
local  app  indexer  peer map=app
# pg_ident.conf: the account the job runs as, and the role it signs in as
app    indexer-job  indexer
```

A runtime that opens no socket of its own, a Cloudflare Worker, connects over a WebSocket: the `webSocket` transport
opens `open(url)` for each session and each CancelRequest, and the WebSocket's far end splices each binary message's
bytes to the server's socket, both ways, knowing nothing of the protocol. The URL is `wss:`, so the connection is TLS
its runtime makes, which grizzle neither configures nor verifies: grizzle's TLS policy is no part of it, and no
SSLRequest is sent. The connection carries no password: the far end is the authenticator. It admits the caller by its
own means, a secret in the upgrade request that `open` sends, holds the startup to the role it admitted, and the server
signs the session in by the far end's operating-system account, mapped to that role, as over a Unix socket. A server
that asks for a password is refused (`PasswordAsked`), and a password or bearer token beside a WebSocket is a type
error. The far end carries the session's statements and rows and stands for the server, so it is one you trust with
both.

```ts
/** A Worker connects over a WebSocket whose far end admits it and splices it to the server's socket. */
export const EdgeIndexerLayer = gRuntime.DbLayer.make({
	driver: pgDriver,
	transport: { kind: "webSocket", url: "wss://db.example.com/", open: (url) => new WebSocket(url) },
	database: "app",
	login: IndexerServed,
	pool: { max: 1 }
})
```

The server's `pg_hba.conf` authenticates the spliced socket by the far end's account: `local  app  indexer  peer
map=edge`, its `pg_ident.conf` mapping the far end's account to the role (`edge  far-end  indexer`).

### Errors and outcomes with Effect

A program's call is an Effect. A write answers `accepted` or `unchanged`; everything that goes wrong is a typed error
tagged by what happened, such as `refused` (a rule said no, naming it), `outsideWorld` or `transient`, so
`Effect.catchTag` and `Effect.catchTags` handle each. Its `retry` is `"safe"` exactly when running the call again can
help. Write outcomes, read states and events carry `_tag` the same way. grizzle never retries on its own.

```ts
/** A post as the client sends it, decoded with Effect Schema. */
const NewPost = Schema.Struct({ slug: Schema.String, title: Schema.String, body: Schema.String })

/** POST /posts: 201 written, 200 already there, 409 refused by a rule, 422 not a post. */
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
			Effect.catchTags({
				refused: () => Effect.succeed(409),
				SchemaError: () => Effect.succeed(422)
			}),
			Effect.map((status) => new Response(null, { status }))
		)
	)
```

### Migrations and deploys

Change the schema, run `grizzle generate` again, and it drafts the next folder from the committed snapshot, never
from the live database. It guesses no renames and drops nothing you didn't declare:

```sh
pnpm exec grizzle generate grizzle.config.ts --rename Post.body=Post.text
pnpm exec grizzle generate grizzle.config.ts --drop Post.legacy
```

A new required column on a table with rows gets a marked placeholder for you to fill, and `check` refuses the folder
until you do. Run `grizzle migrate` from CI or your deploy: it applies the pending files in order, then checks that the
database matches the snapshot. A migration is downtime for the app: while it runs, calls fail with a `stale` error, so
deploy the new served files right after.

### Testing without a database

`@bjornpagen/grizzle/compile` reads a schema the way the database would, with no SQL sent. `gCompile.insertPreview`
shows what a write would store, the values grizzle keeps included:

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

For everything else, run your tests against a real PostgreSQL 19: `grizzle migrate` into a fresh database, then open
`Db`s exactly as production does.

## Testing

grizzle's own checks come in two weights.

- **Every change** passes the light checks: `pnpm types`, the typecheck; `pnpm oxlint`; `pnpm format`; `pnpm
  dead-code`; and the test files the change touches, `pnpm test:properties <paths>`.
- **Once, at the end, on trunk**, the heavy suites run: every property of the unit and types tiers (`pnpm test`) and
  the database tier against the local PostgreSQL 19 cluster (`pnpm test:network`), both at once under the release
  seed in `pnpm release`. They do not run for each change.

This README is part of the suite: each `ts` block is mirrored in `test/types/examples/fixtures/` and compiled there,
and each `sql` block is lines of the SQL `grizzle generate` drafts for those fixtures. [CONTRIBUTING.md](CONTRIBUTING.md)
has every command and how a property is written.

## Coming from Drizzle

| Drizzle | grizzle |
| --- | --- |
| `pgTable("posts", { ... })` | `g.relation("Post", { ... }, ["org", "slug"])` |
| `serial()`, `uuid().defaultRandom()` | natural keys, `g.instant`, `g.sha256` |
| `.references(() => posts.id)` | `g.contained(g.on(Comment, "org", "post"), g.on(Post, "org", "slug"))` |
| `check("name", sql\`...\`)` | `g.check("Name", Post, (p) => ...)`, or a typed field |
| `db.select().from(posts).where(...)` | `g.query(Blog).rule((r) => r.match(Post, ...).where(...).find(...))` |
| `db.transaction(async (tx) => ...)` | a `g.ChangeSet`: one write, judged whole at commit |
| `pgPolicy(...)` | a `g.role` with `contexts` and `scope` |
| `drizzle-kit generate`, `migrate` | `grizzle generate`, `grizzle migrate` |

## Learn more

- [CONTRIBUTING.md](CONTRIBUTING.md): how grizzle is built and tested.
- [docs/schema.md](docs/schema.md), [docs/reads-and-writes.md](docs/reads-and-writes.md),
  [docs/access.md](docs/access.md), [docs/errors-and-concurrency.md](docs/errors-and-concurrency.md),
  [docs/operations.md](docs/operations.md) and [docs/limits.md](docs/limits.md): the reference, rule by rule.
- [docs/multi-schema-design.md](docs/multi-schema-design.md): the design record of levels and installations, whose
  rules as built are docs/schema.md's "Levels".
- [docs/open-work.md](docs/open-work.md): the known open items, engine limitations, test-suite cost and test gaps,
  each with its cause and planned fix.
- [packages/grizzle/skills/grizzle/SKILL.md](packages/grizzle/skills/grizzle/SKILL.md): the agent guide to the
  migration loop, every refusal and its fix.

## License

0BSD
