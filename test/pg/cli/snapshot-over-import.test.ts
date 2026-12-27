/**
 * A multi-body `g.snapshot` combining local relations and `g.import` views across two principals on stock PostgreSQL 19:
 * SnapImpPub publishes `PublishedItem` as `publishedItems` to both `viewerA` and `viewerB` of SnapImpCon, which imports
 * it `g.sameBundle` as `ImportedItem` beside its own local `LocalNote` table. Its snapshot `combined` reads:
 *
 * - `notes`: local `LocalNote` rows for `itemId`;
 * - `items`: imported `ImportedItem` rows for `itemId` (through each principal's own barrier view);
 * - `joined`: local `LocalNote` joined with imported `ImportedItem` for `itemId`;
 * - `notesWithItem`: local `LocalNote` root with a nested child `item` reading imported `ImportedItem`.
 *
 * Verified on PostgreSQL 19 through `grizzle generate`, `grizzle migrate new`, `grizzle migrate` and
 * `@bjornpagen/grizzle/run`'s `snapshot`:
 *
 * (a) Both `viewerA` and `viewerB` succeed through `RoleSnapshot` using distinct per-principal barrier views (each
 *     principal's bodies and nested children name only its own barrier view and PG19 refuses cross-view reads with
 *     42501) and receive exact rows for all four bodies;
 * (b) Index-seek pushdown holds through the barrier view (`EXPLAIN (ANALYZE, FORMAT JSON)` uses index scans on
 *     `"SnapImpPub"."PublishedItem"` with zero sequential scans over 500+ rows);
 * (c) Atomic `REPEATABLE READ` visibility across local and imported bodies: rows committed to both `"SnapImpPub"."PublishedItem"`
 *     and `"SnapImpCon"."LocalNote"` while the snapshot's transaction is open and blocked on `PublishedItem` are seen
 *     by none of its bodies or children, and seen by all four bodies in the next call;
 * (d) Removing `viewerB`'s publication grant causes `grizzle generate` to refuse cleanly (`GZ1102`, `NotARecipient`),
 *     never falling back to `viewerA`'s barrier view.
 *
 * Wait note: `awaitFact` polls `pg_locks` / `pg_stat_activity` on a 10 ms cadence for the snapshot backend to block
 * (`AccessShareLock`, `NOT granted`) behind `admin`'s `ACCESS EXCLUSIVE` lock on `"SnapImpPub"."PublishedItem"`.
 * PostgreSQL emits no notification, lock, or pipe event when another backend enters a lock wait; the 10 ms cadence sets
 * only polling latency, while the verdict is the observed catalog row raced against early exit under its 20 s deadline.
 *
 * Oracle: a second implementation, computing each body's rows in JavaScript from the written publisher and consumer rows,
 * plus PostgreSQL 19's `REPEATABLE READ`, index-seek pushdown, and barrier-view privilege specifications.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import * as Pg from "pg"
import {
	asSuperuser,
	dropRoles,
	grizzle,
	jsonOf,
	node,
	type Printed,
	printedJson,
	rows
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the snapshot-over-import test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

/**
 * Filler items inserted into `"SnapImpPub"."PublishedItem"` so PostgreSQL's planner distinguishes an indexed key probe
 * through the barrier view from a sequential scan.
 *
 * @limitKind provisional
 * @owner the snapshot-over-import test (test/pg/cli)
 * @unit items
 * @scope one installation of SnapImpPub
 * @guards a 2-row table where PostgreSQL chooses a sequential scan even with pushdown intact
 */
const fillerItemCount = 500

const empty = Template.database({
	declaredIn: import.meta,
	name: "snapshot-over-import",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const pubRoot = "SnapImpPub"
const conRoot = "SnapImpCon"

const config = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["consumer.schema.ts", "grants.schema.ts", "publisher.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const publisher = `import * as g from "@bjornpagen/grizzle/schema"

export const PublishedItem = g.relation(
	"PublishedItem",
	{ id: g.int4, code: g.int4, label: g.str.bytes(64) },
	(i) => [i.id]
)
export const publishedItems = g.publish("publishedItems", PublishedItem, (i) => [i.id, i.code, i.label])
export const ${pubRoot} = g.schema("${pubRoot}", [PublishedItem], [publishedItems])
export const editor = g.principal("editor", ${pubRoot}, [], [], [], [], [], [], [], [])
export const editor_app = g.loginRole("editor_app", ${pubRoot}, [editor], 4, 10_000)
`

const consumer = `import * as g from "@bjornpagen/grizzle/schema"
import { publishedItems } from "./publisher.schema.ts"

export const ImportedItem = g.import(
	"ImportedItem",
	{ publication: publishedItems, definition: g.sameBundle },
	(p) => [p.id, p.code, p.label],
	(i) => [i.id]
)
export const LocalNote = g.relation(
	"LocalNote",
	{ id: g.int4, itemId: g.int4, body: g.str.bytes(64) },
	(n) => [n.id]
)
export const ${conRoot} = g.schema("${conRoot}", [ImportedItem, LocalNote], [])

export const combined = g
	.snapshot("combined", ${conRoot})
	.params({ itemId: g.int4 })
	.bodies((q) => ({
		notes: q.rule((r, p) => {
			const { n } = r.vars({ n: LocalNote })
			return r
				.atom(LocalNote, { id: n.id, itemId: p.itemId, body: n.body })
				.project({ id: n.id, body: n.body })
		}),
		items: q.rule((r, p) => {
			const { i } = r.vars({ i: ImportedItem })
			return r
				.atom(ImportedItem, { id: p.itemId, code: i.code, label: i.label })
				.project({ id: p.itemId, code: i.code, label: i.label })
		}),
		joined: q.rule((r, p) => {
			const { n } = r.vars({ n: LocalNote })
			const { i } = r.vars({ i: ImportedItem })
			return r
				.atom(LocalNote, { id: n.id, itemId: p.itemId, body: n.body })
				.atom(ImportedItem, { id: p.itemId, code: i.code, label: i.label })
				.project({ noteId: n.id, body: n.body, label: i.label })
		}),
		notesWithItem: q
			.rule((r, p) => {
				const { n } = r.vars({ n: LocalNote })
				return r
					.atom(LocalNote, { id: n.id, itemId: p.itemId, body: n.body })
					.project({ id: n.id, itemId: p.itemId, body: n.body })
			})
			.nest(
				{
					item: (c, parent) =>
						c.rule((r) => {
							const { i } = r.vars({ i: ImportedItem })
							return r
								.atom(ImportedItem, { id: parent.itemId, code: i.code, label: i.label })
								.project({ code: i.code, label: i.label })
						})
				},
				g.many
			)
	}))

export const viewerA = g.principal(
	"viewerA",
	${conRoot},
	[],
	[combined],
	[],
	[],
	[],
	[g.policy(LocalNote, g.allTuples)],
	[],
	[]
)
export const viewerB = g.principal(
	"viewerB",
	${conRoot},
	[],
	[combined],
	[],
	[],
	[],
	[g.policy(LocalNote, g.allTuples)],
	[],
	[]
)
export const viewer_app = g.loginRole("viewer_app", ${conRoot}, [viewerA, viewerB], 4, 20_000)
`

const grantsFor = (
	recipients: ReadonlyArray<string>
) => `import * as g from "@bjornpagen/grizzle/schema"
import { ${Arr.join(recipients, ", ")} } from "./consumer.schema.ts"
import { publishedItems } from "./publisher.schema.ts"

export const publishedItemsGrant = g.grant(publishedItems, [${Arr.join(recipients, ", ")}])
`

interface PubItem {
	readonly id: number
	readonly code: number
	readonly label: string
}

interface NoteRow {
	readonly id: number
	readonly itemId: number
	readonly body: string
}

const initialItems: ReadonlyArray<PubItem> = [
	{ id: 1, code: 101, label: "alpha" },
	{ id: 2, code: 202, label: "beta" }
]

const initialNotes: ReadonlyArray<NoteRow> = [
	{ id: 10, itemId: 1, body: "first-note" },
	{ id: 11, itemId: 1, body: "second-note" },
	{ id: 20, itemId: 2, body: "beta-note" }
]

const lateItem: PubItem = { id: 3, code: 303, label: "gamma" }
const lateNote: NoteRow = { id: 30, itemId: 3, body: "gamma-note" }

const model = (
	writtenItems: ReadonlyArray<PubItem>,
	writtenNotes: ReadonlyArray<NoteRow>,
	itemId: number
) => {
	const notes = Arr.sort(
		Arr.filter(writtenNotes, (n) => n.itemId === itemId),
		(a: NoteRow, b: NoteRow) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
	)
	const items = Arr.sort(
		Arr.filter(writtenItems, (i) => i.id === itemId),
		(a: PubItem, b: PubItem) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
	)
	const joined = Arr.flatMap(notes, (n) =>
		Arr.map(items, (i) => ({ noteId: n.id, body: n.body, label: i.label }))
	)
	const notesWithItem = Arr.map(notes, (n) => ({
		id: n.id,
		itemId: n.itemId,
		body: n.body,
		item: Arr.map(items, (i) => ({ code: i.code, label: i.label }))
	}))
	return {
		notes: Arr.map(notes, (n) => ({ id: n.id, body: n.body })),
		items: Arr.map(items, (i) => ({ id: i.id, code: i.code, label: i.label })),
		joined,
		notesWithItem
	}
}

const expected: ReadonlyArray<Printed> = [
	model(initialItems, initialNotes, 1),
	model(initialItems, initialNotes, 2),
	model(initialItems, initialNotes, 3),
	model(initialItems, initialNotes, 1),
	model(initialItems, initialNotes, 2),
	model(initialItems, initialNotes, 3),
	model(initialItems, initialNotes, 3),
	model([...initialItems, lateItem], [...initialNotes, lateNote], 3),
	model([...initialItems, lateItem], [...initialNotes, lateNote], 3)
]

/**
 * Runs `combined` as both `viewerA` and `viewerB` over items 1, 2, 3, verifies per-principal barrier-view SQL
 * segregation and `EXPLAIN (ANALYZE, FORMAT JSON)` index-seek pushdown on `"SnapImpPub"."PublishedItem"`, then tests
 * atomic `REPEATABLE READ` visibility across local + imported bodies and nested children using a catalog
 * fact-observing wait on `pg_catalog.pg_locks` / `pg_catalog.pg_stat_activity` (re-querying every 10 ms via
 * Effect.sleep, raced against premature snapshot completion) until blocked on `"SnapImpPub"."PublishedItem"`.
 */
const clientProgram = (viewA: string, viewB: string) =>
	Arr.join(
		[
			`import { Duration, Effect, ManagedRuntime, Option } from "effect"`,
			`import pg from "pg"`,
			`import * as G from "@bjornpagen/grizzle/run"`,
			`import * as T from "./consumer.schema.g.js"`,
			`const awaitFact = (check) => Effect.gen(function* () { let seen = yield* check; while (Option.isNone(seen)) { yield* Effect.sleep(Duration.millis(10)); seen = yield* check } return seen.value })`,
			`const textsOf = (bodies) => bodies.flatMap((b) => [b.prepared.statement.text, ...b.children.map((c) => c.prepared.statement.text)])`,
			`const aTexts = textsOf(T.combined.calls.viewerA)`,
			`const bTexts = textsOf(T.combined.calls.viewerB)`,
			`if (!aTexts.some((t) => t.includes("${viewA}")) || aTexts.some((t) => t.includes("${viewB}"))) throw new Error("viewerA statements did not isolate its barrier view")`,
			`if (!bTexts.some((t) => t.includes("${viewB}")) || bTexts.some((t) => t.includes("${viewA}"))) throw new Error("viewerB statements did not isolate its barrier view")`,
			`const childA = T.combined.calls.viewerA.find((b) => b.name === "notesWithItem")?.children[0]?.prepared.statement.text ?? ""`,
			`const childB = T.combined.calls.viewerB.find((b) => b.name === "notesWithItem")?.children[0]?.prepared.statement.text ?? ""`,
			`if (!childA.includes("${viewA}") || childA.includes("${viewB}")) throw new Error("viewerA nested child did not use viewerA barrier view")`,
			`if (!childB.includes("${viewB}") || childB.includes("${viewA}")) throw new Error("viewerB nested child did not use viewerB barrier view")`,
			`const nodesOf = (n) => (n && typeof n === "object" ? [n, ...(Array.isArray(n.Plans) ? n.Plans.flatMap(nodesOf) : [])] : [])`,
			`const indexDriven = new Set(["Index Scan", "Index Only Scan", "Bitmap Heap Scan"])`,
			`const explainClient = new pg.Client()`,
			`await explainClient.connect()`,
			`for (const [roleName, dbRole, bodies] of [["viewerA", "r__${conRoot}__viewerA", T.combined.calls.viewerA], ["viewerB", "r__${conRoot}__viewerB", T.combined.calls.viewerB]]) {`,
			`	await explainClient.query(\`RESET ROLE; SET ROLE "\${dbRole}"\`)`,
			`	for (const bodyName of ["items", "joined"]) {`,
			`		const stmt = bodies.find((b) => b.name === bodyName).prepared.statement.text`,
			`		const r = await explainClient.query({ text: \`EXPLAIN (ANALYZE, FORMAT JSON) \${stmt}\`, values: [1] })`,
			`		const plan = r.rows[0]["QUERY PLAN"][0].Plan`,
			`		const pubScans = nodesOf(plan).filter((n) => n["Relation Name"] === "PublishedItem")`,
			`		if (pubScans.length === 0 || pubScans.some((n) => !indexDriven.has(n["Node Type"]))) {`,
			`			throw new Error(\`\${roleName}.\${bodyName} lost index pushdown on PublishedItem: \${JSON.stringify(pubScans)}\`)`,
			`		}`,
			`	}`,
			`}`,
			`await explainClient.end()`,
			`const runtime = ManagedRuntime.make(G.NodeDb.layer({ login: T.viewer_app, deploymentId: "snapshot-over-import", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))`,
			`const call = (op) => runtime.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds")))`,
			`const pA = G.principal(T.viewer_app.roles.viewerA, {})`,
			`const pB = G.principal(T.viewer_app.roles.viewerB, {})`,
			`const out = []`,
			`for (const itemId of [1, 2, 3]) { const r = await call(G.snapshot(T.combined, { itemId }, pA)); out.push(r._tag === "Success" ? r.success : r._tag) }`,
			`for (const itemId of [1, 2, 3]) { const r = await call(G.snapshot(T.combined, { itemId }, pB)); out.push(r._tag === "Success" ? r.success : r._tag) }`,
			`const admin = new pg.Client()`,
			`const probe = new pg.Client()`,
			`await admin.connect()`,
			`await probe.connect()`,
			`await admin.query("BEGIN")`,
			`await admin.query('LOCK TABLE "${pubRoot}"."PublishedItem" IN ACCESS EXCLUSIVE MODE')`,
			`const blocker = (await admin.query("SELECT pg_catalog.pg_backend_pid() AS pid")).rows[0].pid`,
			`const pending = call(G.snapshot(T.combined, { itemId: 3 }, pA))`,
			`await Effect.runPromise(Effect.raceFirst(awaitFact(Effect.promise(() => probe.query(\`SELECT FROM pg_catalog.pg_locks l`,
			`	JOIN pg_catalog.pg_stat_activity a ON a.pid = l.pid AND a.datid = l.database`,
			`	WHERE a.datname = pg_catalog.current_database() AND a.usename = 'l__${conRoot}__viewer_app'`,
			`	  AND a.backend_xmin IS NOT NULL AND l.locktype = 'relation'`,
			`	  AND l.relation = '"${pubRoot}"."PublishedItem"'::regclass`,
			`	  AND l.mode = 'AccessShareLock' AND NOT l.granted`,
			`	  AND $1 = ANY(pg_catalog.pg_blocking_pids(l.pid))\`, [blocker])).pipe(Effect.map((r) => (r.rowCount >= 1 ? Option.some(true) : Option.none())))), Effect.promise(() => pending).pipe(Effect.flatMap(() => Effect.fail(new Error("snapshot ended before blocking on PublishedItem"))))))`,
			`await admin.query('INSERT INTO "${pubRoot}"."PublishedItem" (id, code, label) VALUES (3, 303, \\'gamma\\')')`,
			`await admin.query('INSERT INTO "${conRoot}"."LocalNote" (id, "itemId", body) VALUES (30, 3, \\'gamma-note\\')')`,
			`await admin.query("COMMIT")`,
			`const during = await pending`,
			`out.push(during._tag === "Success" ? during.success : during._tag)`,
			`const afterA = await call(G.snapshot(T.combined, { itemId: 3 }, pA))`,
			`out.push(afterA._tag === "Success" ? afterA.success : afterA._tag)`,
			`const afterB = await call(G.snapshot(T.combined, { itemId: 3 }, pB))`,
			`out.push(afterB._tag === "Success" ? afterB.success : afterB._tag)`,
			`await admin.end()`,
			`await probe.end()`,
			`await runtime.dispose()`,
			`console.log(JSON.stringify(out, (_, v) => (typeof v === "bigint" ? String(v) : v)))`
		],
		"\n"
	)

/** A statement's SQLSTATE when executed as `role`, or "ok". */
const stateAs = (member: PgMember, database: string, role: string, sql: string) =>
	Effect.scoped(
		Effect.acquireUseRelease(
			Effect.promise(() => {
				const client = new Pg.Client({
					host: member.socket,
					port: member.port,
					user: bootstrapSuperuser(),
					database
				})
				return client.connect().then(() => client)
			}),
			(client) =>
				Effect.promise(() =>
					client
						.query(`SET ROLE "${role}"`)
						.then(() => client.query(sql))
						.then(
							() => "ok",
							(e: unknown) => (e instanceof Pg.DatabaseError ? String(e.code) : "no server error")
						)
				),
			(client) => Effect.promise(() => client.end())
		)
	)

const sequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-snap-import-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, config)
			yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisher)
			yield* fs.writeFileString(`${dir}/consumer.schema.ts`, consumer)
			yield* fs.writeFileString(`${dir}/grants.schema.ts`, grantsFor(["viewerA", "viewerB"]))
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const lines = (r: { readonly lines: ReadonlyArray<string> }) => Arr.join(r.lines, "; ")

			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${lines(generated)}`)
			const js = yield* fs.readFileString(`${dir}/consumer.schema.g.js`)
			const dts = yield* fs.readFileString(`${dir}/consumer.schema.g.d.ts`)
			assert.ok(
				Str.includes('tag: "RoleSnapshot", name: "combined"')(js),
				"generated module emits RoleSnapshot for a snapshot reading an imported relation"
			)
			assert.ok(
				Str.includes("R.RoleSnapshot<combined$Input, combined$Row,")(dts),
				"generated declarations type combined as R.RoleSnapshot"
			)

			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${lines(drafted)}`)
			const migrated = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(migrated.status, 0, `migrate: ${lines(migrated)}`)

			const q = (sql: string) => rows(member, database, sql)
			const barrierRows = yield* q(
				`SELECT DISTINCT c.relname, g.grantee FROM pg_catalog.pg_class AS c
				 JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
				 JOIN information_schema.role_column_grants AS g
				   ON g.table_schema = n.nspname AND g.table_name = c.relname AND g.privilege_type = 'SELECT'
				 WHERE n.nspname = '__grizzle__${conRoot}__imports' AND c.relkind = 'v'
				   AND g.grantee IN ('r__${conRoot}__viewerA', 'r__${conRoot}__viewerB')
				 ORDER BY g.grantee`
			)
			assert.equal(
				barrierRows.length,
				2,
				`two distinct barrier views (one per principal): ${Arr.join(barrierRows, ", ")}`
			)
			const viewA = Str.split(barrierRows[0] ?? "", "|")[0]
			const viewB = Str.split(barrierRows[1] ?? "", "|")[0]
			assert.ok(
				viewA !== viewB && Str.startsWith("pb__")(viewA) && Str.startsWith("pb__")(viewB),
				"viewerA and viewerB hold distinct barrier views"
			)
			assert.ok(
				Str.includes(viewA)(js) && Str.includes(viewB)(js),
				"generated RoleSnapshot references both principals' own barrier views"
			)

			const aReadsB = yield* stateAs(
				member,
				database,
				`r__${conRoot}__viewerA`,
				`SELECT id FROM "__grizzle__${conRoot}__imports"."${viewB}"`
			)
			const bReadsA = yield* stateAs(
				member,
				database,
				`r__${conRoot}__viewerB`,
				`SELECT id FROM "__grizzle__${conRoot}__imports"."${viewA}"`
			)
			assert.equal(aReadsB, "42501", "viewerA is refused viewerB's barrier view")
			assert.equal(bReadsA, "42501", "viewerB is refused viewerA's barrier view")

			yield* q(
				`INSERT INTO "${pubRoot}"."PublishedItem" (id, code, label) VALUES ${Arr.join(
					Arr.map(initialItems, (i) => `(${i.id}, ${i.code}, '${i.label}')`),
					", "
				)}`
			)
			yield* q(
				`INSERT INTO "${pubRoot}"."PublishedItem" (id, code, label) SELECT i, i * 10, 'filler-' || i::text FROM generate_series(100, ${String(99 + fillerItemCount)}) AS i`
			)
			yield* q(`ANALYZE "${pubRoot}"."PublishedItem"`)
			yield* q(
				`INSERT INTO "${conRoot}"."LocalNote" (id, "itemId", body) VALUES ${Arr.join(
					Arr.map(initialNotes, (n) => `(${n.id}, ${n.itemId}, '${n.body}')`),
					", "
				)}`
			)

			const answered = yield* node(
				dir,
				clientProgram(viewA, viewB),
				[],
				member,
				database,
				asSuperuser
			)
			assert.equal(answered.status, 0, `the client: ${lines(answered)}`)
			assert.deepEqual(
				printedJson(answered),
				jsonOf(expected),
				"both principals read exact rows across local, imported, joined, and nested-import bodies under one atomic REPEATABLE READ snapshot"
			)

			yield* fs.writeFileString(`${dir}/grants.schema.ts`, grantsFor(["viewerA"]))
			const unoffered = yield* run(["generate", "grizzle.config.ts"])
			assert.ok(
				unoffered.status !== 0 && Arr.some(unoffered.lines, Str.includes("GZ1102")),
				`unoffered principal viewerB is refused with GZ1102: status=${unoffered.status} ${lines(unoffered)}`
			)
		})
	)

export const aSnapshotCombiningLocalAndImportedRelationsRunsPerPrincipalAtomically =
	property.exhaust(
		finite((source) =>
			source.draw(
				element(["two principals reading local + imported + joined + nested-import bodies"])
			)
		),
		{
			needs: { db: Database.fresh(empty), checkout: Checkout.dir },
			situations: [],
			check:
				({ db, checkout }) =>
				() =>
					Effect.scoped(
						Effect.gen(function* () {
							const checkoutRoot = yield* checkout
							const clone = yield* db
							const drop = Effect.all([
								dropRoles(clone.member, clone.name, conRoot),
								dropRoles(clone.member, clone.name, pubRoot)
							])
							yield* sequence(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(drop))
						})
					),
			oracle: {
				kind: "second-implementation",
				name: "each body's rows computed in JavaScript from the written publisher and consumer rows"
			},
			box: "a multi-body snapshot over local LocalNote, imported PublishedItem, their join, and a nested child over PublishedItem, served to two principals on PostgreSQL 19",
			kept: [],
			kills: []
		}
	)
