/**
 * Derived least privilege on stock PostgreSQL 19, end to end: the TS schemas of test/pg/cli/access drafted, generated
 * and migrated by the command line with the engine the Idris gate built, then the cluster's catalog and each role
 * asked what it may do:
 *
 * - "derived grants" (access.schema.ts): every column privilege and table DELETE the installation's principal roles
 *   hold is exactly what their served programs touch: `browser`'s read role SELECT on Item's id and title (itemTitles),
 *   `tagger`'s writer role INSERT on Tag's columns and SELECT on its conflict target (tagItems), and nothing else for
 *   any role (no UPDATE, no DELETE, no unread column);
 * - "direct DML": a statement outside a role's programs is refused by PostgreSQL (42501): the read role inserting,
 *   updating, deleting or reading an unread column, the writer role reading or deleting what it only inserts;
 * - "opened layer" (opened.schema.ts): `learner`'s read role holds exactly what myAnswers and itemTitles read; it opens Catalog, so its read role reads Item at every tuple, while Answer, under its scope,
 *   only in the learner's own rows;
 * - "dead policy" (dead-policy.schema.ts): a policy over a relation no served program touches is refused at compile,
 *   GZ0718 DeadPolicy, and nothing is installed;
 * - "opens beside scope" (opens-scoped.schema.ts): opening a layer whose relation holds the scope's refinement is
 *   refused at compile, GZ0718 OpenBesideScope;
 * - "no policy" (no-policy.schema.ts), "no policy through a derived relation" (no-policy-derived.schema.ts): a read of a
 *   relation no policy, scope or opened layer of its principal covers, joined directly or read through a derived
 *   relation's body, is refused at compile, GZ0702 NoReadPolicy, and nothing is installed; and in every installed case
 *   no principal role holds a privilege on a table without row security on and a policy to that role, so "row security
 *   on, no policy, zero rows" cannot be installed;
 * - "relation read" (relation-read.schema.ts): a principal naming a relation among its reads (no program) under a
 *   policy of every tuple is served that read: its policy is live (no GZ0718) and its read role selects the relation's
 *   every column, at every tuple, and nothing else;
 * - "two families of one owner" (families.schema.ts): a writer inserting the members of two families one Bag owns
 *   installs, each of its append policies stated once on each table (two of one name on one table fail 42710);
 * - "a join past the planner's cap" (fenced.schema.ts): a read and a write each joining ten relations, over the
 *   planner's cap of eight, so the planner fences an antijoin's inner side, which reads two of Section's three
 *   columns: each of `placer`'s roles holds exactly the columns its programs read, Section's `engine` not among them,
 *   and the read and the write, called through the generated module as the login, both succeed. A fence naming every
 *   column of its relations is refused by PostgreSQL at the call (42501, metis's Testing grader at its generation 2);
 * - "a semijoin eliminated by an inclusion" (included.schema.ts): `visible` and `note`'s read-back each state
 *   `Entry{kind} ⋉ EntryOwner{identifier, owner}` while `ownedEntryOfItsKind` proves `EntryOwner(identifier, kind) ⊆
 *   Entry(identifier, kind)`: post-Opt, `SemijoinByInclusion` rewrites both to read EntryOwner.kind directly. Each of
 *   `keeper`'s roles holds SELECT on EntryOwner.kind (from the post-Opt proved logical IR) and never on EntryOwner's
 *   unread `secret`, and both the read and the write succeed through the generated module as the login.
 *
 * Oracle: the specification (Access.Privileges: a principal's roles hold exactly its served programs' touches; a policy
 * states rows alone), and PostgreSQL's privilege checks.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import * as Pg from "pg"
import { asSuperuser, dropRoles, grizzle, node } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind measured
 * @evidence the empty template of test/pg/cli/apply.test.ts, built under the same budget.
 * @scope one template build of an empty database on one member
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "access",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** A client of the database as the cluster's superuser, every cell its text, ended with the scope. */
const client = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const c = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database,
				types: { getTypeParser: () => (text: string) => text }
			})
			return c.connect().then(() => c)
		}),
		(c) => Effect.promise(() => c.end())
	)

/** A statement's rows, each its cells joined by `|`. */
const query = (c: Pg.Client, sql: string) =>
	Effect.map(
		Effect.promise(() => c.query({ text: sql, rowMode: "array" })),
		(r) => Arr.map(r.rows, (row: ReadonlyArray<unknown>) => Arr.join(Arr.map(row, String), "|"))
	)

/** A statement's SQLSTATE: the code it fails with, or "ok". */
const stateOf = (c: Pg.Client, sql: string) =>
	Effect.promise(() =>
		c.query(sql).then(
			() => "ok",
			(e: unknown) =>
				typeof e === "object" && e !== null && "code" in e ? String(e.code) : "unknown"
		)
	)

/** A statement's SQLSTATE ("ok" when it succeeds) and its rows, each its cells joined by `|` (none when it fails). */
const attempt = (c: Pg.Client, sql: string) =>
	Effect.promise(() =>
		c.query({ text: sql, rowMode: "array" }).then(
			(r) => ({
				state: "ok",
				rows: Arr.map(r.rows, (row: ReadonlyArray<unknown>) => Arr.join(Arr.map(row, String), "|"))
			}),
			(e: unknown) => ({
				state: typeof e === "object" && e !== null && "code" in e ? String(e.code) : "unknown",
				rows: new Array<string>()
			})
		)
	)

/**
 * The principal roles' roster: each column privilege (SELECT, INSERT, UPDATE) and table DELETE a principal role of the
 * installation `root` holds on a table of Catalog or Ledger, as `<r|w>__<principal>|<table>|<column or *>|<privilege>`.
 */
const roster = (root: string) => `
WITH roles AS (
  SELECT rolname, pg_catalog.regexp_replace(rolname, '^([rw])__.*__([^_]+)$', '\\1__\\2') AS short
  FROM pg_catalog.pg_roles WHERE rolname ~ '^[rw]__${root}__'
), tables AS (
  SELECT c.oid, c.relname FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname IN ('Catalog', 'Ledger') AND c.relkind IN ('r', 'p')
), columns AS (
  SELECT t.oid, t.relname, a.attname FROM tables t JOIN pg_catalog.pg_attribute a ON a.attrelid = t.oid
  WHERE a.attnum > 0 AND NOT a.attisdropped
), privileges AS (
  SELECT r.short, c.relname, c.attname::text AS col, p.priv
  FROM roles r CROSS JOIN columns c CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE')) AS p(priv)
  WHERE pg_catalog.has_column_privilege(r.rolname, c.oid, c.attname, p.priv)
  UNION ALL
  SELECT r.short, t.relname, '*', 'DELETE' FROM roles r CROSS JOIN tables t
  WHERE pg_catalog.has_table_privilege(r.rolname, t.oid, 'DELETE')
)
SELECT short, relname, col, priv FROM privileges ORDER BY 1, 2, 3, 4`

/**
 * What the principal roles hold: exactly their served programs' touches. tagItems' insert is `ON CONFLICT (item, tag)
 * DO NOTHING` (an insert of a tuple already held is no change), and PostgreSQL 19 requires SELECT on a conflict
 * target's columns (42501 without it), so the writer reads Tag's key and nothing else of it.
 */
const derived: ReadonlyArray<string> = [
	"r__browser|Item|id|SELECT",
	"r__browser|Item|title|SELECT",
	"w__tagger|Tag|item|INSERT",
	"w__tagger|Tag|item|SELECT",
	"w__tagger|Tag|tag|INSERT",
	"w__tagger|Tag|tag|SELECT"
]

/**
 * Each principal role of the installation `root` holding a privilege on a table with no row security policy TO it, or on
 * a table whose row security is off, as `<role>|<table>`: none, so no table stands with row security on and no policy
 * for a role granted it (zero rows, silently), nor with row security off.
 */
const unpoliced = (root: string) => `
WITH roles AS (
  SELECT oid, rolname FROM pg_catalog.pg_roles WHERE rolname ~ '^[rw]__${root}__'
), tables AS (
  SELECT c.oid, c.relname, c.relrowsecurity FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname IN ('Catalog', 'Ledger') AND c.relkind IN ('r', 'p')
)
SELECT r.rolname || '|' || t.relname FROM roles r CROSS JOIN tables t
WHERE (pg_catalog.has_any_column_privilege(r.oid, t.oid, 'SELECT, INSERT, UPDATE')
       OR pg_catalog.has_table_privilege(r.oid, t.oid, 'DELETE'))
  AND (NOT t.relrowsecurity
       OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policy p WHERE p.polrelid = t.oid AND r.oid = ANY (p.polroles)))
ORDER BY 1`

/** What the scoped learner's read role holds: what myAnswers and itemTitles read. */
const derivedOpened: ReadonlyArray<string> = [
	"r__learner|Answer|child|SELECT",
	"r__learner|Answer|item|SELECT",
	"r__learner|Answer|value|SELECT",
	"r__learner|Item|id|SELECT",
	"r__learner|Item|title|SELECT"
]

/**
 * What the placer's roles hold: the read role what `unplaced` reads, the writer role what `place` reads and inserts
 * (its insert is `ON CONFLICT (test, start) DO NOTHING`, so it reads Placed's key). Neither holds Section's `engine`,
 * which no program reads.
 */
const derivedFenced: ReadonlyArray<string> = [
	"r__placer|Member|start|SELECT",
	"r__placer|Member|test|SELECT",
	"r__placer|Section|section|SELECT",
	"r__placer|Section|test|SELECT",
	"r__placer|Step|from|SELECT",
	"r__placer|Step|to|SELECT",
	"w__placer|Member|start|SELECT",
	"w__placer|Member|test|SELECT",
	"w__placer|Placed|start|INSERT",
	"w__placer|Placed|start|SELECT",
	"w__placer|Placed|test|INSERT",
	"w__placer|Placed|test|SELECT",
	"w__placer|Section|section|SELECT",
	"w__placer|Section|test|SELECT",
	"w__placer|Step|from|SELECT",
	"w__placer|Step|to|SELECT"
]

/**
 * What `keeper`'s roles hold for included.schema.ts: the authored reads plus EntryOwner's `kind` read by the post-Opt
 * proved logical IR (`SemijoinByInclusion`), and never EntryOwner's unread `secret`.
 */
const derivedIncluded: ReadonlyArray<string> = [
	"r__keeper|Entry|identifier|SELECT",
	"r__keeper|Entry|kind|SELECT",
	"r__keeper|EntryOwner|identifier|SELECT",
	"r__keeper|EntryOwner|kind|SELECT",
	"r__keeper|EntryOwner|owner|SELECT",
	"w__keeper|Entry|identifier|SELECT",
	"w__keeper|Entry|kind|SELECT",
	"w__keeper|EntryOwner|identifier|SELECT",
	"w__keeper|EntryOwner|kind|SELECT",
	"w__keeper|EntryOwner|owner|SELECT",
	"w__keeper|Note|identifier|INSERT",
	"w__keeper|Note|identifier|SELECT"
]

/**
 * `visible`, then `note`, of included.schema.ts, through the module generated beside it, run by a child of this
 * process's own Node as an application runs it under the login `app`: one JSON line with both answers.
 */
const includedClient = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./included.schema.g.js"`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.app, deploymentId: "access-included", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
		`const p = G.principal(T.app.roles.keeper, {})`,
		`const read = await call(G.read(T.visible, { kind: 2n, owner: 7n }, p))`,
		`const write = await call(G.write(T.note, { identifier: 99n, kind: 2n, owner: 7n }, p))`,
		`console.log(JSON.stringify({ read: read._tag === "Success" ? read.success.map((row) => String(row.identifier)) : read, write: write._tag === "Success" ? write.success.visible.map((row) => String(row.identifier)) : write }))`
	],
	"\n"
)

/**
 * `unplaced`, then `place`, of fenced.schema.ts from 1, through the module generated beside it, run by a child of this
 * process's own Node as an application runs it under the login `app`: one JSON line, the read's rows and the write's
 * tag, or each one's failure.
 */
const fencedClient = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./fenced.schema.g.js"`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.app, deploymentId: "access-fenced", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
		`const p = G.principal(T.app.roles.placer, {})`,
		`const read = await call(G.read(T.unplaced, { test: 1n }, p))`,
		`const write = await call(G.write(T.place, { test: 1n }, p))`,
		`console.log(JSON.stringify({ read: read._tag === "Success" ? read.success.map((row) => [String(row.test), String(row.start)]) : read, write: write._tag === "Success" ? "Success" : write }))`
	],
	"\n"
)

/** The role of `principal` on `side` (r or w) of the installation `root`. */
const roleOf = (root: string, side: "r" | "w", principal: string) =>
	`${side}__${root}__${principal}`

/** `sql` run as `role` with `claims` set, in a transaction rolled back after: its SQLSTATE and its rows. */
const asRole = (c: Pg.Client, role: string, claims: string, sql: string) =>
	Effect.gen(function* () {
		yield* query(c, "BEGIN")
		yield* query(c, `SET LOCAL ROLE "${role}"`)
		yield* query(c, `SELECT set_config('grizzle_r.claims', '${claims}', true)`)
		const answered = yield* attempt(c, sql)
		yield* stateOf(c, "ROLLBACK")
		return answered
	})

/** The project of `module` (a file of test/pg/cli/access) in a fresh directory: its schema, a configuration, the checkout's packages. */
const projectOf = (checkoutRoot: string, module: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-access-" })
		const schema = yield* fs.readFileString(`${checkoutRoot}/test/pg/cli/access/${module}`)
		yield* fs.writeFileString(`${dir}/${module}`, schema)
		yield* fs.writeFileString(
			`${dir}/grizzle.config.ts`,
			`export default { modules: ["${module}"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] }\n`
		)
		yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
		return dir
	})

const steps = [
	["migrate", "new", "grizzle.config.ts", "init"],
	["generate", "grizzle.config.ts"],
	["migrate", "grizzle.config.ts", "--lock-wait", "2"]
] as const

/** `module` installed, each step of the command line asserted: its project's directory. */
const installed = (checkoutRoot: string, member: PgMember, database: string, module: string) =>
	Effect.gen(function* () {
		const dir = yield* projectOf(checkoutRoot, module)
		for (const argv of steps) {
			const ran = yield* grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`)
		}
		return dir
	})

/**
 * `module`'s project run through the command line's steps until one fails: that step's lines, which name `code` and
 * `fault` at the refused node, and no installation in the database.
 */
const refused = (
	checkoutRoot: string,
	member: PgMember,
	database: string,
	module: string,
	code: string,
	fault: string
) =>
	Effect.gen(function* () {
		const dir = yield* projectOf(checkoutRoot, module)
		let lines: ReadonlyArray<string> = []
		let failed = false
		for (const argv of steps) {
			const ran = yield* grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			if (ran.status === 0) {
				continue
			}
			failed = true
			lines = ran.lines
			break
		}
		assert.ok(failed, `${module} is refused`)
		assert.ok(
			Arr.some(lines, (l) => Str.includes(code)(l) && Str.includes(fault)(l)),
			`${module} is refused with ${code} ${fault}: ${Arr.join(lines, "; ")}`
		)
		const admin = yield* client(member, database)
		const namespaces = yield* query(
			admin,
			`SELECT nspname FROM pg_catalog.pg_namespace WHERE nspname LIKE '%grizzle%' ORDER BY 1`
		)
		assert.deepEqual(namespaces, [], `${module} installs nothing`)
	})

const learnerA = '{"Session__sub":"learner-a"}'

const cases = [
	"derived grants",
	"direct DML",
	"opened layer",
	"dead policy",
	"opens beside scope",
	"no policy",
	"no policy through a derived relation",
	"relation read",
	"two families of one owner",
	"a join past the planner's cap",
	"a semijoin eliminated by an inclusion"
] as const
type Case = (typeof cases)[number]

const run = (which: Case, checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		switch (which) {
			case "dead policy":
				return yield* refused(
					checkoutRoot,
					member,
					database,
					"dead-policy.schema.ts",
					"GZ0718",
					"principal `Dead.browser` holds a policy over `Dead.Tag`, which no program its logins serve touches"
				)
			case "opens beside scope":
				return yield* refused(
					checkoutRoot,
					member,
					database,
					"opens-scoped.schema.ts",
					"GZ0718",
					"principal `Opened.learner` opens the layer `Opened`, whose relation `Opened.Answer` holds an attribute of `Opened.LearnerId`"
				)
			case "no policy":
				return yield* refused(
					checkoutRoot,
					member,
					database,
					"no-policy.schema.ts",
					"GZ0702",
					"reads `Bare.Tag`, which no policy of the role lets it read"
				)
			case "no policy through a derived relation":
				return yield* refused(
					checkoutRoot,
					member,
					database,
					"no-policy-derived.schema.ts",
					"GZ0702",
					"reads `BareDerived.Tag`, which no policy of the role lets it read"
				)
			case "relation read": {
				yield* installed(checkoutRoot, member, database, "relation-read.schema.ts")
				const admin = yield* client(member, database)
				const held = yield* query(admin, roster("Catalog"))
				const bare = yield* query(admin, unpoliced("Catalog"))
				assert.deepEqual(bare, [], "no role holds a grant on a table without a policy to it")
				assert.deepEqual(
					held,
					["r__reader|Thing|id|SELECT", "r__reader|Thing|label|SELECT"],
					"the reader's read role selects every column of the relation it reads by name, and nothing else"
				)
				yield* query(
					admin,
					`INSERT INTO "Catalog"."Thing" (id, label) VALUES (1, 'one'), (2, 'two')`
				)
				const things = yield* asRole(
					admin,
					roleOf("Catalog", "r", "reader"),
					"{}",
					`SELECT id, label FROM "Catalog"."Thing" ORDER BY id`
				)
				assert.deepEqual(
					things,
					{ state: "ok", rows: ["1|one", "2|two"] },
					"the reader reads Thing at every tuple"
				)
				return
			}
			case "two families of one owner": {
				yield* installed(checkoutRoot, member, database, "families.schema.ts")
				const admin = yield* client(member, database)
				const policies = yield* query(
					admin,
					`SELECT c.relname || '|' || p.polname FROM pg_catalog.pg_policy p JOIN pg_catalog.pg_class c ON c.oid = p.polrelid
					 JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'Catalog' AND p.polname LIKE 'packer__append%' ORDER BY 1`
				)
				assert.deepEqual(
					policies,
					[
						"Bag|packer__append__policy",
						"Bag|packer__append_select__policy",
						"Line|packer__append_select__policy",
						"Tag|packer__append_select__policy"
					],
					"each append policy once on each table"
				)
				return
			}
			case "a join past the planner's cap": {
				const dir = yield* installed(checkoutRoot, member, database, "fenced.schema.ts")
				const admin = yield* client(member, database)
				const held = yield* query(admin, roster("Catalog"))
				const bare = yield* query(admin, unpoliced("Catalog"))
				assert.deepEqual(bare, [], "no role holds a grant on a table without a policy to it")
				assert.deepEqual(
					held,
					[...derivedFenced],
					"each of the placer's roles holds exactly what its programs touch, never Section's engine"
				)
				yield* query(
					admin,
					`INSERT INTO "Catalog"."Step" ("from", "to") VALUES (1, 2), (2, 3), (3, 4), (4, 5), (5, 6), (6, 7), (7, 8)`
				)
				yield* query(admin, `INSERT INTO "Catalog"."Member" (test, start) VALUES (8, 1), (8, 5)`)
				yield* query(
					admin,
					`INSERT INTO "Catalog"."Section" (test, section, engine) VALUES (8, 3, 9)`
				)
				const answered = yield* node(dir, fencedClient, [], member, database, asSuperuser)
				assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
				assert.deepEqual(
					Arr.filter(answered.lines, Str.startsWith('{"read":')),
					['{"read":[["8","1"]],"write":"Success"}'],
					"the read answers the member seven Steps away with no section before its start, and the write is accepted"
				)
				const placed = yield* query(
					admin,
					`SELECT test, start FROM "Catalog"."Placed" ORDER BY 1, 2`
				)
				assert.deepEqual(placed, ["8|1"], "the write placed that member")
				return
			}
			case "a semijoin eliminated by an inclusion": {
				const dir = yield* installed(checkoutRoot, member, database, "included.schema.ts")
				const admin = yield* client(member, database)
				const held = yield* query(admin, roster("Ledger"))
				const bare = yield* query(admin, unpoliced("Ledger"))
				assert.deepEqual(bare, [], "no role holds a grant on a table without a policy to it")
				assert.deepEqual(
					held,
					[...derivedIncluded],
					"each of keeper's roles holds EntryOwner.kind from post-Opt IR and never EntryOwner.secret"
				)
				yield* query(
					admin,
					`INSERT INTO "Ledger"."Entry" (identifier, kind) VALUES (10, 2), (20, 2), (30, 3)`
				)
				yield* query(
					admin,
					`INSERT INTO "Ledger"."EntryOwner" (identifier, kind, owner, secret) VALUES (10, 2, 7, 111), (20, 2, 8, 222), (30, 3, 7, 333)`
				)
				const answered = yield* node(dir, includedClient, [], member, database, asSuperuser)
				assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
				assert.deepEqual(
					Arr.filter(answered.lines, Str.startsWith('{"read":')),
					['{"read":["10"],"write":["10"]}'],
					"both visible and note's read-back succeed as keeper and answer entry 10"
				)
				const notes = yield* query(
					admin,
					`SELECT identifier FROM "Ledger"."Note" ORDER BY identifier`
				)
				assert.deepEqual(notes, ["99"], "note inserted its row")
				return
			}
			case "derived grants": {
				yield* installed(checkoutRoot, member, database, "access.schema.ts")
				const admin = yield* client(member, database)
				const held = yield* query(admin, roster("Catalog"))
				const bare = yield* query(admin, unpoliced("Catalog"))
				assert.deepEqual(bare, [], "no role holds a grant on a table without a policy to it")
				assert.deepEqual(
					held,
					[...derived],
					"each principal role holds exactly what its served programs touch"
				)
				return
			}
			case "direct DML": {
				yield* installed(checkoutRoot, member, database, "access.schema.ts")
				const admin = yield* client(member, database)
				yield* query(
					admin,
					`INSERT INTO "Catalog"."Item" (id, title, cost) VALUES ('i1', 'one', 1)`
				)
				const refusedAs = (role: string, sql: string) =>
					Effect.map(asRole(admin, role, "{}", sql), (r) =>
						assert.equal(r.state, "42501", `${role}: ${sql}`)
					)
				const browser = roleOf("Catalog", "r", "browser")
				yield* refusedAs(browser, `SELECT cost FROM "Catalog"."Item"`)
				yield* refusedAs(
					browser,
					`INSERT INTO "Catalog"."Item" (id, title, cost) VALUES ('i9', 'x', 0)`
				)
				yield* refusedAs(browser, `UPDATE "Catalog"."Item" SET title = 'x'`)
				yield* refusedAs(browser, `DELETE FROM "Catalog"."Item"`)
				yield* refusedAs(browser, `SELECT item FROM "Catalog"."Tag"`)
				const reads = yield* asRole(admin, browser, "{}", `SELECT id, title FROM "Catalog"."Item"`)
				assert.deepEqual(
					reads,
					{ state: "ok", rows: ["i1|one"] },
					"browser reads what itemTitles reads"
				)
				const tagger = roleOf("Catalog", "w", "tagger")
				yield* refusedAs(tagger, `SELECT title FROM "Catalog"."Item"`)
				yield* refusedAs(tagger, `DELETE FROM "Catalog"."Tag"`)
				yield* refusedAs(tagger, `UPDATE "Catalog"."Tag" SET tag = 'x'`)
				yield* refusedAs(
					tagger,
					`INSERT INTO "Catalog"."Item" (id, title, cost) VALUES ('i9', 'x', 0)`
				)
				yield* refusedAs(
					roleOf("Catalog", "r", "tagger"),
					`INSERT INTO "Catalog"."Tag" (item, tag) VALUES ('i1', 'a')`
				)
				const inserts = yield* asRole(
					admin,
					tagger,
					"{}",
					`INSERT INTO "Catalog"."Tag" (item, tag) VALUES ('i1', 'a')`
				)
				assert.equal(inserts.state, "ok", "tagger's writer role inserts a Tag")
				return
			}
			case "opened layer": {
				yield* installed(checkoutRoot, member, database, "opened.schema.ts")
				const admin = yield* client(member, database)
				const held = yield* query(admin, roster("Ledger"))
				const bare = yield* query(admin, unpoliced("Ledger"))
				assert.deepEqual(bare, [], "no role holds a grant on a table without a policy to it")
				assert.deepEqual(
					held,
					[...derivedOpened],
					"the learner's read role holds exactly what its reads touch"
				)
				yield* query(
					admin,
					`INSERT INTO "Catalog"."Item" (id, title, cost) VALUES ('i1', 'one', 1), ('i2', 'two', 2)`
				)
				yield* query(
					admin,
					`INSERT INTO "Ledger"."Answer" (child, item, value) VALUES ('learner-a', 'i1', 'x'), ('learner-b', 'i2', 'y')`
				)
				const learner = roleOf("Ledger", "r", "learner")
				const items = yield* asRole(
					admin,
					learner,
					learnerA,
					`SELECT id, title FROM "Catalog"."Item" ORDER BY id`
				)
				assert.deepEqual(
					items,
					{ state: "ok", rows: ["i1|one", "i2|two"] },
					"the opened Catalog's Item is read at every tuple"
				)
				const answers = yield* asRole(
					admin,
					learner,
					learnerA,
					`SELECT child, item, value FROM "Ledger"."Answer" ORDER BY item`
				)
				assert.deepEqual(
					answers,
					{ state: "ok", rows: ["learner-a|i1|x"] },
					"the scoped Answer is read only in the learner's rows"
				)
				return
			}
		}
	})

/** Each principal role of an installation migrated on stock PostgreSQL 19 holds exactly its served programs' touches. */
export const aPrincipalHoldsExactlyWhatItsProgramsTouch = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(which) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const roots = ["Ledger", "Catalog", "Dead", "Opened", "Bare", "BareDerived"]
						yield* run(which, checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(Effect.forEach(roots, (r) => dropRoles(clone.member, clone.name, r)))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "Access.Privileges (a principal's roles hold exactly its served programs' touches) and PostgreSQL's privilege checks"
		},
		box: "a content layer and a learner layer over it; a reader, an inserter and a scoped reader opening the content layer; a dead policy; an open beside a scope; a relation read by name; two families of one owner; a read and a write of ten relations in one join over a relation read in part",
		kept: [],
		kills: [
			{
				file: "compiler/src/Grizzle/Ddl/Access.idr",
				original:
					"        ++ (if pv.deletes then [ DbGrant WriterRole (GrantDelete WriterWrites table writerRole)",
				replacement:
					"        ++ (if True then [ DbGrant WriterRole (GrantDelete WriterWrites table writerRole)",
				why: "Every writer role holds DELETE on every relation it touches, which no program of tagger's deletes."
			},
			{
				file: "compiler/src/Grizzle/Ddl/Access.idr",
				original:
					"  Done (when rs (map (\\c => DbGrant ReadRole (GrantSelect table c readRole)) rs",
				replacement:
					"  Done (when (rs ++ ws) (map (\\c => DbGrant ReadRole (GrantSelect table c readRole)) (rs ++ ws)",
				why: "A read role also selects the columns its principal's writes read, which no read program of it reads: tagger's read role selects Tag."
			},
			{
				file: "compiler/src/Grizzle/Access/Privileges.idr",
				original:
					"      FromPolicy => if touched bp.principal bp.policyRelation || elem bp.principal psql then []",
				replacement: "      FromPolicy => if True then []",
				why: "A policy over a relation no served program touches is installed, granting nothing, instead of refused."
			},
			{
				file: "compiler/src/Grizzle/Access/Endpoint.idr",
				original: "              ReadGranted _ => Done touch",
				replacement: "              ReadGranted _ => Done (MkServedTouches p AsReader [] [])",
				why: "qti-pie's author_app at v40: a principal's read of a relation by name touches nothing, so its policy is refused GZ0718 DeadPolicy and its read role selects nothing."
			},
			{
				file: "compiler/src/Grizzle/Ddl/Access.idr",
				original: "          readTables = nub (concatMap (\\(o, m, _, _, _) => [o, m]) fams)",
				replacement: "          readTables = concatMap (\\(o, m, _, _, _) => [o, m]) fams",
				why: "R4-ICE's current-counts: an owner of two families gets its append policy once per family, two of one name on one table, and the installation fails 42710."
			},
			{
				file: "compiler/src/Grizzle/Check/Access.idr",
				original: "    one sc = if not (decided (decEqDecl sc.principal o.principal)) then [] else",
				replacement: "    one sc = if True then [] else",
				why: "A scoped principal opens a layer holding its scope's refinement, reading every learner's answers."
			},
			{
				file: "compiler/src/Grizzle/Plan/Project.idr",
				original: "    [] => Right (narrowed q)",
				replacement: "    [] => Right q",
				why: "metis's Testing grader at its generation 2: a fence's select list names every column of its relations, Section's unread `engine` among them, which the role is not granted, so PostgreSQL refuses the read and the write at the call (42501)."
			}
		]
	}
)
