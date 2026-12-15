/**
 * A clock stamp on stock PostgreSQL 19, end to end: an installation whose relation holds a stamp is drafted, generated
 * and migrated by the command line with the engine the Idris gate built (over its compile input, already described),
 * and its write program called as its principal's read role, as the runtime calls it:
 *
 * - "own clock": the e2e fixture (compiler/core/test/desc-corpus/e2e-v1-0.desc) with Tag stamped, `when` an int8
 *   stamp after its key (item, tag), on Tag's own clock:
 *   - one call stamping (i1, a) twice and (i2, a) once writes two rows, each stamped with its call's transaction time
 *     in microseconds since the epoch;
 *   - a call whose transaction began after another's, stamping (i1, b) first, holds the key's head: the other's call
 *     waits on it (pg_blocking_pids) and, once the first commits, takes the first's stamp + 1, later than its own
 *     transaction time;
 *   - the read role reads no stamp (no program of it reads `when`: its privileges are its programs' touches) and the
 *     writer role reads no clock head (42501 each);
 * - "unit's clock": QTI's DocumentChange as the importer carries v1's (packages/oracle/src/import): keyed
 *   (identifier, kind, at), `at` a v1 instant, under the unit TimebackKey keyed (identifier, kind), so its stamp is
 *   on TimebackKey's clock, and its caller's rows state no `at`: two calls of one key stamp increasing, the second
 *   past the first;
 * - "the DSL's group clock": a schema of the TypeScript API, `g.stamp(g.int8)` on a relation under its child's lock
 *   group (qti-pie's ResponseSnapshot.at): two serialized calls of one child stamp strictly increasing, each past its
 *   own transaction's time, a third child's call apart.
 *
 * Oracle: the specification, Check.Schema.Stamp's header (a stamp is greatest(the call's time in microseconds, the
 * key's head + 1), one per key per call, in its calls' commit order) and v1's HostRowsOf (an insert's rows state no
 * instant).
 */

import { importRoots } from "@bjornpagen/grizzle-oracle/import"
import { parseJson } from "@bjornpagen/grizzle-oracle/json"
import * as g from "@bjornpagen/grizzle-schema"
import type { CompileInput, Relation } from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { decodeInput, encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, Fiber, FileSystem, Option, String as Str } from "effect"
import * as Pg from "pg"
import { dropRoles, grizzleDescribed } from "#test/pg/cli/cli.fixtures.ts"
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, Fiber, FileSystem, Option, String as Str } from "effect"
import {
	begin,
	client,
	dropRoles,
	installed,
	projectOf,
	query,
	readRole,
	stateOf,
	writeFunction
} from "#test/pg/cli/cli.fixtures.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
	name: "stamp",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** The e2e fixture's Tag, its stamp `when` after its key: an int8 stamp on Tag's own clock. */
const stampedTag = (r: Relation): Relation =>
	r.name !== "Tag" || r.definition.kind !== "base"
		? r
		: {
				...r,
				definition: {
					...r.definition,
					key: [...r.definition.key, "when"],
					attributes: [
						...r.definition.attributes,
						{ name: "when", type: { kind: "int8" }, writing: { kind: "stamp" } }
					]
				}
			}

/** The e2e fixture's compile input with Tag stamped, as its canonical text. */
const ownClockInput = (corpus: string): string => {
	const decoded = decodeInput(Str.trim(corpus))
	assert.ok(decoded.kind === "decoded", "the e2e fixture reads")
	const input: CompileInput = decoded.input
	const stamped: CompileInput = {
		...input,
		description: {
			...input.description,
			schemas: Arr.map(input.description.schemas, (s) => ({
				...s,
				relations: Arr.map(s.relations, stampedTag)
			}))
		}
	}
	const written = encodeInput(stamped)
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** v1's DocumentChange under TimebackKey, with one change set inserting the caller's rows of it, as the oracle dumps v1. */
const documentChangeDump = (): string => {
	const caller = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
	const instant = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"instant"}}`
	const unit = `{"kind":"unit","name":"TimebackKey","heading":[{"field":"identifier","type":{"kind":"pg","type":"int8"}},{"field":"kind","type":{"kind":"pg","type":"int8"}}],"sealed":false,"borrows":"bulk"}`
	const program = `{"kind":"changeSet","changeSet":{"strata":[{"members":[{"op":"insert","relation":"DocumentChange","member":{"kind":"array","slot":"s"}}]}],"reads":[],"bindings":[],"boundRows":{}}}`
	return `{"roots":["Docs"],"layers":[{"name":"Docs","bases":[],"statements":[${unit}],"relations":[{"kind":"relation","name":"DocumentChange","fields":{"identifier":${caller},"kind":${caller},"at":${instant}},"primaryKey":["identifier","kind","at"]}]}],"logins":[{"name":"app","login":{"name":"app","roles":[{"name":"user","relations":[{"kind":"whole","name":"DocumentChange"}],"insert":["DocumentChange"],"write":[],"contexts":[],"scope":[]}],"connections":{"kind":"sessions","count":4},"sla":{"millis":500}},"workloads":[{"over":"user","desc":{"schema":"Docs","programs":{"record":${program}}}}]}]}`
}

/** DocumentChange's compile input, as the importer carries it, as its canonical text. */
const unitClockInput = (): string => {
	const [imported] = importRoots(
		defined(Option.getOrUndefined(parseJson(documentChangeDump())), "the dump is JSON")
	)
	const only = defined(imported, "one root")
	assert.deepEqual(
		Arr.map(only.gaps, (g) => g.construct),
		[],
		"DocumentChange imports whole"
	)
	const written = encodeInput(only.input)
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** qti-pie's response snapshots in the TypeScript API: each stamped per child, under the child's lock group. */
const groupClockInput = (checkoutRoot: string): string => {
	const Child = g.lockGroup("Child", { child: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
	const Snapshot = g.relationUnder(
		Child,
		"Snapshot",
		{ child: g.int8, at: g.stamp(g.int8) },
		(r) => [r.child, r.at]
	)
	const Snaps = g.schema("Snaps", [Snapshot], [Child])
	const snap = g.updateProgram(
		"snap",
		Snaps,
		g.call,
		g
			.transition(Snaps)
			.params({ rows: g.tuplesOf(Snapshot) })
			.changes((u, p) => [u.insert(Snapshot, p.rows)]),
		[],
		[],
		() => []
	)
	const user = g.principal(
		"user",
		Snaps,
		[],
		[Snapshot],
		[snap],
		[],
		[],
		[g.policy(Snapshot, g.allTuples)],
		[],
		[]
	)
	const app = g.loginRole("app", Snaps, [user], 4, 500)
	const described = descOf(checkoutRoot, [
		{ module: "Snaps.schema.ts", export: "Snaps", value: Snaps },
		{ module: "Snaps.schema.ts", export: "Child", value: Child },
		{ module: "Snaps.schema.ts", export: "snap", value: snap },
		{ module: "Snaps.schema.ts", export: "user", value: user },
		{ module: "Snaps.schema.ts", export: "app", value: app }
	])
	assert.ok(described.kind === "described", "the DSL's stamped schema is described")
	const [input] = described.inputs
	const written = encodeInput(defined(input, "one installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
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

/** The one write program of the installation `root`: its function's schema-qualified name. */
const writeFunction = (c: Pg.Client, root: string) =>
	Effect.map(
		query(
			c,
			`SELECT format('%I.%I', n.nspname, p.proname) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${root}' AND p.proname LIKE 'w\\_\\_%'`
		),
		(names) => defined(Arr.head(names).pipe(Option.getOrUndefined), `${root}'s write program`)
	)

/** The read role of the installation `root`'s one principal. */
const readRole = (c: Pg.Client, root: string) =>
	Effect.map(
		query(c, `SELECT rolname FROM pg_catalog.pg_roles WHERE rolname LIKE 'r\\_\\_${root}\\_\\_%'`),
		(names) => defined(Arr.head(names).pipe(Option.getOrUndefined), `${root}'s read role`)
	)

/** A transaction begun as the read role, the claims set, as the runtime begins a call. */
const begin = (c: Pg.Client, role: string) =>
	Effect.andThen(
		query(c, "BEGIN"),
		Effect.andThen(
			query(c, `SET LOCAL ROLE "${role}"`),
			query(c, "SELECT set_config('grizzle_r.claims', '{}', true)")
		)
	)

/** The installation in `descs` drafted, generated and migrated in `dir` by the command line, each run asserted. */
const installed = (
	checkoutRoot: string,
	dir: string,
	descs: ReadonlyArray<string>,
	member: PgMember,
	database: string
) =>
	Effect.forEach(
		[
			["migrate", "new", "grizzle.config.ts", "init"],
			["generate", "grizzle.config.ts"],
			["migrate", "grizzle.config.ts", "--lock-wait", "2"]
		],
		(argv) =>
			Effect.map(grizzleDescribed(checkoutRoot, dir, descs, argv, member, database), (ran) =>
				assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`)
			)
	)

/** A project in a fresh directory of the scope holding `inputs` by root: their files, its configuration, the checkout's packages. */
const projectOf = (checkoutRoot: string, inputs: ReadonlyArray<readonly [string, string]>) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-stamp-" })
		yield* Effect.forEach(inputs, ([root, text]) => fs.writeFileString(`${dir}/${root}.desc`, text))
		yield* fs.writeFileString(
			`${dir}/grizzle.config.ts`,
			`export default { modules: [${Arr.join(
				Arr.map(inputs, ([root]) => `"${root}.schema.ts"`),
				", "
			)}], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] }\n`
		)
		yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
		return { dir, descs: Arr.map(inputs, ([root]) => `${dir}/${root}.desc`) }
	})

=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const ownClock = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const corpus = yield* fs.readFileString(
			`${checkoutRoot}/compiler/core/test/desc-corpus/e2e-v1-0.desc`
		)
		const { dir, descs } = yield* projectOf(checkoutRoot, [["Web", ownClockInput(corpus)]])
		yield* installed(checkoutRoot, dir, descs, member, database)
		const admin = yield* client(member, database)
		yield* query(admin, `INSERT INTO "Web"."Item" (id, title) VALUES ('i1', 'one'), ('i2', 'two')`)
		const write = yield* writeFunction(admin, "Web")
		const role = yield* readRole(admin, "Web")
		const call = (items: string, tags: string) =>
			`SELECT ${write}(ARRAY[${items}]::"Web"."ItemId"[], ARRAY[${tags}]::text[])`

		const once = yield* client(member, database)
		yield* begin(once, role)
		const [now] = yield* query(
			once,
			"SELECT (extract(epoch FROM pg_catalog.now()) * 1000000)::int8"
		)
		yield* query(once, call("'i1', 'i1', 'i2'", "'a', 'a', 'a'"))
		yield* query(once, "COMMIT")
		const stamped = yield* query(
			admin,
			`SELECT item, tag, "when" FROM "Web"."Tag" ORDER BY item, tag`
		)
		assert.deepEqual(
			stamped,
			[`i1|a|${now ?? ""}`, `i2|a|${now ?? ""}`],
			"one call stamps each key once, at its transaction time in microseconds"
		)

		const b = yield* client(member, database)
		const a = yield* client(member, database)
		yield* begin(b, role)
		const [bNow] = yield* query(b, "SELECT (extract(epoch FROM pg_catalog.now()) * 1000000)::int8")
		yield* begin(a, role)
		yield* query(a, call("'i1'", "'b'"))
		const pids = yield* query(b, "SELECT pg_catalog.pg_backend_pid()")
		const bPid = defined(Arr.head(pids).pipe(Option.getOrUndefined), "b's pid")
		const waiting = yield* Effect.forkChild(query(b, call("'i1'", "'b'")))
		const blocked = yield* Effect.repeat(
			query(admin, `SELECT cardinality(pg_catalog.pg_blocking_pids(${bPid}))`),
			{ until: (n) => n[0] !== "0" }
		)
		assert.notEqual(blocked[0], "0", "the later call waits on the key's head")
		yield* query(a, "COMMIT")
		yield* Fiber.join(waiting)
		yield* query(b, "COMMIT")
		const stamps = yield* query(
			admin,
			`SELECT "when" FROM "Web"."Tag" WHERE item = 'i1' AND tag = 'b' ORDER BY "when"`
		)
		const [first, second] = stamps
		assert.equal(stamps.length, 2, "both calls stamp (1, b)")
		assert.equal(
			BigInt(second ?? "0"),
			BigInt(first ?? "0") + 1n,
			"the waiting call takes the first's stamp + 1"
		)
		assert.ok(BigInt(second ?? "0") > BigInt(bNow ?? "0"), "past its own transaction time")

		const reader = yield* client(member, database)
		yield* begin(reader, role)
		const byStamp = yield* stateOf(
			reader,
			`SELECT tag FROM "Web"."Tag" WHERE item = 'i1' AND "when" >= ${first ?? "0"} ORDER BY tag`
		)
		assert.equal(byStamp, "42501", "the read role reads no stamp: no program of it reads `when`")
		yield* query(reader, "ROLLBACK")
		const writer = yield* client(member, database)
		yield* query(writer, "BEGIN")
		yield* query(writer, `SET LOCAL ROLE "${Str.replace("r__", "w__")(role)}"`)
		const headRead = yield* stateOf(
			writer,
			`SELECT count(*) FROM "__grizzle__Web"."kh__c__Web__Tag__when"`
		)
		assert.equal(headRead, "42501", "the writer role reads no clock head")
		yield* query(writer, "ROLLBACK")
	})

const unitClock = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const { dir, descs } = yield* projectOf(checkoutRoot, [["Docs", unitClockInput()]])
		yield* installed(checkoutRoot, dir, descs, member, database)
		const admin = yield* client(member, database)
		const write = yield* writeFunction(admin, "Docs")
		const role = yield* readRole(admin, "Docs")
		const call = `SELECT ${write}(ARRAY[7]::int8[], ARRAY[1]::int8[])`
		for (const _ of [1, 2]) {
			const c = yield* client(member, database)
			yield* begin(c, role)
			yield* query(c, call)
			yield* query(c, "COMMIT")
		}
		const stamps = yield* query(
			admin,
			`SELECT at FROM "Docs"."DocumentChange" WHERE identifier = 7 AND kind = 1 ORDER BY at`
		)
		const [first, second] = stamps
		assert.equal(stamps.length, 2, "two calls of one key write two rows")
		assert.ok(
			BigInt(second ?? "0") > BigInt(first ?? "0"),
			"the second call's stamp is past the first's"
		)
	})

const groupClock = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const { dir, descs } = yield* projectOf(checkoutRoot, [
			["Snaps", groupClockInput(checkoutRoot)]
		])
		yield* installed(checkoutRoot, dir, descs, member, database)
		const admin = yield* client(member, database)
		const write = yield* writeFunction(admin, "Snaps")
		const role = yield* readRole(admin, "Snaps")
		const call = (child: number) => `SELECT ${write}(ARRAY[${child}]::int8[])`
		const nows: Array<bigint> = []
		for (const child of [7, 7, 8]) {
			const c = yield* client(member, database)
			yield* begin(c, role)
			const [now] = yield* query(c, "SELECT (extract(epoch FROM pg_catalog.now()) * 1000000)::int8")
			nows.push(BigInt(now ?? "0"))
			yield* query(c, call(child))
			yield* query(c, "COMMIT")
		}
		const stamps = Arr.map(
			yield* query(admin, `SELECT at FROM "Snaps"."Snapshot" WHERE child = 7 ORDER BY at`),
			(x) => BigInt(x)
		)
		const [first, second] = stamps
		assert.equal(stamps.length, 2, "two calls of one child write two rows")
		assert.ok(
			first !== undefined && second !== undefined && second > first,
			"the second call of a child stamps strictly past the first"
		)
		assert.ok(
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			first !== undefined &&
				second !== undefined &&
				first >= (nows[0] ?? 0n) &&
				second >= (nows[1] ?? 0n),
=======
			first >= (nows[0] ?? 0n) && second >= (nows[1] ?? 0n),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			first >= (nows[0] ?? 0n) && second >= (nows[1] ?? 0n),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			first >= (nows[0] ?? 0n) && second >= (nows[1] ?? 0n),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			"each stamp is at or past its own call's transaction time"
		)
		const other = yield* query(admin, `SELECT count(*) FROM "Snaps"."Snapshot" WHERE child = 8`)
		assert.deepEqual(other, ["1"], "another child's call stamps on its own clock")
	})

const cases = ["own clock", "unit's clock", "the DSL's group clock"] as const

/** A clock stamp drafted, migrated and written on a fresh database of stock PostgreSQL 19, through the built engine. */
export const aClockStampIsWrittenInItsCallsOrder = property.exhaust(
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
						const root = which === "own clock" ? "Web" : which === "unit's clock" ? "Docs" : "Snaps"
						yield* dropRoles(clone.member, clone.name, root)
						const run =
							which === "own clock" ? ownClock : which === "unit's clock" ? unitClock : groupClock
						yield* run(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "Check.Schema.Stamp's header and v1's HostRowsOf"
		},
		box: "the e2e fixture with Tag stamped on its own clock, QTI's DocumentChange imported under TimebackKey's clock, and a DSL schema stamped under its child's lock group",
		kept: [],
		kills: []
	}
)
