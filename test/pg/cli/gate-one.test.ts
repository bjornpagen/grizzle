/**
 * Gate one on stock PostgreSQL 19, through the public command line and the module it generates: gate one's QTI project
 * (test/fixtures/next-gate) drafted (`grizzle migrate new`), generated (`grizzle generate`), applied to a fresh database
 * (`grizzle migrate`, a repeat changing nothing) and checked (`grizzle check`), once by the bootstrap superuser
 * and once by a managed administrator as PlanetScale gives its default role (no superuser, no parameter grant); then
 * Bjorn's golden of QTI's v1 media write (test/fixtures/next-gate/golden.json, qti-pie's generated v1 at
 * 565d1915): the loader's mediaVerdictsWrite of its input accepted and replayed; modulePathsOf and mediaExtensionsOf
 * of its request, as the reader and as the writer, exactly its expected rows; each of its failures refused naming its constraint and key; and after them the
 * same reads unchanged and every input table holding the input's rows alone, no write partial.
 *
 * It runs the engine the Idris gate built in the checkout (compiler/compile/build/exec/grizzle-compile), a build output no
 * checkout copy a mutant runs in holds, so it states no kill: that copy has no engine to draft with.
 *
 * Oracle: the golden, qti-pie's generated v1 run over the same input.
 */

import {
	canonicalJson,
	isArray,
	isObject,
	type Json,
	jsonArray,
	jsonNull,
	jsonObject,
	readJson
} from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import {
	asSuperuser,
	dropRoles,
	gateProjectAt,
	grizzle,
	node,
	type Runner,
	rows
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the gate-one test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "gate-one",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "TimebackLists"

/** A JSON value's member `key`, or JSON null where it is no object holding one. */
const at = (value: Json, key: string): Json =>
	isObject(value) ? (value.members.get(key) ?? jsonNull) : jsonNull

/** A JSON value's items, or none where it is no array. */
const itemsOf = (value: Json): ReadonlyArray<Json> => (isArray(value) ? value.items : [])

/** Each row of `rows` (arrays of texts) as its cells joined by `|`, sorted: rows compared unordered. */
const sortedRows = (rows: Json): Json =>
	jsonArray(
		Arr.sort(
			Arr.map(itemsOf(rows), (row) =>
				Arr.join(
					Arr.map(itemsOf(row), (cell) => (typeof cell === "string" ? cell : "")),
					"|"
				)
			),
			Order.String
		)
	)

/** A text as JSON, read whole; a text that is no JSON fails the case. */
const jsonOf = (text: string, what: string): Json => {
	const read = readJson(text)
	return read.tag === "Read" ? read.value : assert.fail(`${what} is no JSON`)
}

/**
 * What the golden asks of the client's answer: its write and replay accepted, both roles' reads its expected rows
 * before and after its failures, and each failure refused by its law, naming its key.
 */
const expectedOf = (golden: Json): Json => {
	const reads = jsonObject([
		["paths", sortedRows(at(at(golden, "expected"), "paths"))],
		["extensions", sortedRows(at(at(golden, "expected"), "extensions"))]
	])
	return jsonObject([
		["write", "Success"],
		["reader", reads],
		["writer", reads],
		["replay", "Success"],
		[
			"failures",
			jsonArray(
				Arr.map(itemsOf(at(golden, "failures")), (f) =>
					jsonObject([
						["law", at(f, "law")],
						["keys", jsonArray([at(at(f, "key"), "values")])]
					])
				)
			)
		],
		[
			"after",
			jsonObject([
				["reader", reads],
				["writer", reads]
			])
		]
	])
}

/**
 * The golden's sequence through the module generated in `dir`, run by a child of this process's own Node that imports
 * it as an application does (the generated module, `@bjornpagen/grizzle/run`'s NodeDb, each login by its own name):
 * what it answered, every byte array hex, as one JSON line.
 */
const clientProgram = (golden: string) =>
	Arr.join(
		[
			`import { readFileSync } from "node:fs"`,
			`import { Effect } from "effect"`,
			`import * as G from "@bjornpagen/grizzle/run"`,
			`import * as T from "./qti/TimebackLists.schema.g.js"`,
			`const g = JSON.parse(readFileSync("${golden}", "utf8"))`,
			`const hex = (v) => (v instanceof Uint8Array ? v.toHex() : String(v))`,
			`const bytes = (h) => Uint8Array.fromHex(h)`,
			`const inputOf = (input) => Object.fromEntries(Object.entries(input).map(([t, rs]) => [t, rs.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, k === "url" || k.endsWith("Digest") ? bytes(v) : v])))]))`,
			`const call = (login, op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login, deploymentId: "gate-one", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, pool: G.PoolShare.of(login, 1).pipe((r) => r._tag === "Success" ? r.success : (() => { throw r.failure })()) }))))`,
			`const as = (who) => [T["timeback_" + who + "_app"], G.principal(T["timeback_" + who + "_app"].roles["timeback_" + who + "_app_" + who], {})]`,
			`const write = (input) => { const [l, p] = as("loader"); return call(l, G.write(T.mediaVerdictsWrite, inputOf(input), p)) }`,
			`const rowsOf = (r, names) => r._tag === "Success" ? r.success.map((row) => names.map((n) => hex(row[n])).join("|")).sort() : "refused"`,
			`const reads = async (who) => { const [l, p] = as(who); return { paths: rowsOf(await call(l, G.read(T.modulePathsOf, { digests: g.request.map((h) => ({ configDigest: bytes(h) })) }, p)), ["configDigest", "module", "path"]), extensions: rowsOf(await call(l, G.read(T.mediaExtensionsOf, { digests: g.request.map((h) => ({ mediaDigest: bytes(h) })) }, p)), ["mediaDigest", "extension"]) } }`,
			`const out = { write: (await write(g.input))._tag, reader: await reads("reader"), writer: await reads("writer"), replay: (await write(g.input))._tag, failures: [] }`,
			`for (const f of g.failures) { const r = await write(f.input); out.failures.push(r._tag === "Failure" ? { law: r.failure.constraint.startsWith("key ") ? "primaryKey" : "contained", keys: (r.failure.violating?.rows ?? []).map((row) => Object.fromEntries(Object.entries(row.key).map(([n, v]) => [n, hex(v)]))) } : "accepted") }`,
			`out.after = { reader: await reads("reader"), writer: await reads("writer") }`,
			`console.log(JSON.stringify(out))`
		],
		"\n"
	)

/** Who installs: the config's `installer` and who runs the command line. */
interface Installer {
	readonly config: "bootstrapSuperuser" | "managedAdministrator"
	readonly runner: Runner
}

/**
 * A managed administrator as PlanetScale makes its default role (planetscale.com/docs/postgres/connecting/roles and
 * its quickstart): NOSUPERUSER CREATEDB CREATEROLE INHERIT LOGIN REPLICATION BYPASSRLS, PostgreSQL's predefined roles it
 * is given WITH ADMIN OPTION, and on the database what its owner holds (CREATE, and CONNECT with the grant option); no
 * parameter grant, no membership of any role it does not create.
 */
const managedRole = (database: string): string => `${database}__installer`

const managedSetup = (database: string): ReadonlyArray<string> => {
	const role = `"${managedRole(database)}"`
	return [
		`CREATE ROLE ${role} LOGIN NOSUPERUSER CREATEDB CREATEROLE INHERIT REPLICATION BYPASSRLS PASSWORD 'installer'`,
		`GRANT pg_read_all_data, pg_write_all_data, pg_read_all_settings, pg_read_all_stats, pg_stat_scan_tables, pg_monitor, pg_signal_backend, pg_checkpoint, pg_maintain, pg_use_reserved_connections, pg_create_subscription TO ${role} WITH ADMIN OPTION`,
		`GRANT CREATE, CONNECT ON DATABASE "${database}" TO ${role} WITH GRANT OPTION`
	]
}

/**
 * The managed administrator taken away: first its database privileges with every CONNECT it gave a login (CASCADE)
 * and what it owns handed to the superuser, so the installation's roles drop (dropRoles); then the role itself.
 */
const managedReleased = (database: string): ReadonlyArray<string> => [
	`REVOKE ALL ON DATABASE "${database}" FROM "${managedRole(database)}" CASCADE`,
	`REASSIGN OWNED BY "${managedRole(database)}" TO CURRENT_USER`
]

const managedDropped = (database: string): ReadonlyArray<string> => [
	`DROP OWNED BY "${managedRole(database)}"`,
	`DROP ROLE "${managedRole(database)}"`
]

/**
 * A managed installation's second folder, served through the state transition, then what `grizzle migrate` refuses
 * before any folder: a large object a login stored (one no grizzle program writes) is refused, named with its owner and
 * the statement that removes it, and stands after (GZ0928), and once the operator runs that statement the next run is clean; a role that holds no ADMIN OPTION on the installation's roles is refused,
 * naming each (GZ0927); and a configuration stating the bootstrap superuser, run by a role that is none, is refused
 * (GZ0927).
 */
const refusals = (
	checkoutRoot: string,
	dir: string,
	member: PgMember,
	database: string,
	runner: Extract<Runner, { kind: "installer" }>
) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const login = `l__${root}__timeback_reader_app`
		const migrate = (who: Runner) =>
			grizzle(
				checkoutRoot,
				dir,
				["migrate", "grizzle.config.ts", "--lock-wait", "2"],
				member,
				database,
				who
			)
		const run = (argv: ReadonlyArray<string>) =>
			grizzle(checkoutRoot, dir, argv, member, database, runner)
		// a second folder (the reader's deadline restamped), served through the state transition the installer runs
		const schema = `${dir}/qti/TimebackLists.schema.ts`
		const schemaText = yield* fs.readFileString(schema)
		yield* fs.writeFileString(schema, Str.replace("16_929", "16_931")(schemaText))
		const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "sla"])
		assert.deepEqual(
			[drafted.status, ...drafted.lines],
			[0, `migrations/${root}/2_sla`],
			"a second folder drafts"
		)
		const generated = yield* run(["generate", "grizzle.config.ts"])
		assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
		const second = yield* migrate(runner)
		assert.deepEqual(
			[second.status, ...second.lines],
			[0, `migrations/${root}/1_init already applied`, `migrations/${root}/2_sla applied`],
			"the managed administrator serves a second folder"
		)
		const stored = yield* rows(member, database, `SELECT lo_from_bytea(0, 'x'::bytea)::text`)
		yield* rows(member, database, `ALTER LARGE OBJECT ${stored[0] ?? "0"} OWNER TO "${login}"`)
		const id = stored[0] ?? ""
		const breach = yield* migrate(runner)
		assert.deepEqual(
			[breach.status, ...breach.lines],
			[
				1,
				`${root} GZ0928 large object ${id} of ${login} is stored, a write no grizzle program makes; grizzle removes none: to remove it, run SELECT lo_unlink(${id}) as its owner or a role acting for it, then migrate again`
			],
			"a stored large object is refused, named with its owner and the statement that removes it"
		)
		const kept = yield* rows(member, database, `SELECT pg_catalog.lo_get(${id})::text`)
		assert.deepEqual(
			kept,
			["\\x78"],
			"the refusal removes nothing: the large object and its bytes stand"
		)
		const unlinked = yield* rows(member, database, `SELECT lo_unlink(${id})`)
		assert.deepEqual(unlinked, ["1"], "the operator runs the named statement")
		const after = yield* migrate(runner)
		assert.deepEqual(
			[after.status, ...after.lines],
			[0, `migrations/${root}/1_init already applied`, `migrations/${root}/2_sla already applied`],
			"the next run finds none"
		)
		const other = `${database}__other`
		yield* Effect.forEach(
			[
				`CREATE ROLE "${other}" LOGIN NOSUPERUSER CREATEDB CREATEROLE PASSWORD 'other'`,
				`GRANT CREATE, CONNECT ON DATABASE "${database}" TO "${other}" WITH GRANT OPTION`
			],
			(sql) => rows(member, database, sql)
		)
		const foreign = yield* migrate({ kind: "installer", role: other, password: "other" }).pipe(
			Effect.ensuring(
				Effect.forEach(
					[`REVOKE ALL ON DATABASE "${database}" FROM "${other}" CASCADE`, `DROP ROLE "${other}"`],
					(sql) => rows(member, database, sql)
				)
			)
		)
		assert.equal(foreign.status, 1, `another administrator: ${Arr.join(foreign.lines, "; ")}`)
		assert.ok(
			Arr.every(foreign.lines, (l) =>
				Str.startsWith(
					`${root} GZ0927 the managedAdministrator installer holds no ADMIN OPTION on the installation's role `
				)(l)
			) && foreign.lines.length > 0,
			`each role the other administrator cannot act for is named: ${Arr.join(foreign.lines, "; ")}`
		)
		const config = `${dir}/grizzle.config.ts`
		const managed = yield* fs.readFileString(config)
		yield* fs.writeFileString(
			config,
			Str.replace('installer: "managedAdministrator"', 'installer: "bootstrapSuperuser"')(managed)
		)
		const notSuperuser = yield* migrate(runner)
		yield* fs.writeFileString(config, managed)
		assert.deepEqual(
			[notSuperuser.status, ...notSuperuser.lines],
			[
				1,
				`${root} GZ0927 the bootstrapSuperuser installer is no superuser: connect as the bootstrap superuser, or state installer: "managedAdministrator"`
			],
			"a configuration stating the bootstrap superuser refuses a role that is none"
		)
	})

const sequence = (checkoutRoot: string, member: PgMember, database: string, installer: Installer) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-gate-one-" })
			yield* gateProjectAt(checkoutRoot, dir)
			const config = `${dir}/grizzle.config.ts`
			const configText = yield* fs.readFileString(config)
			yield* fs.writeFileString(
				config,
				Str.replace(
					'installer: "bootstrapSuperuser"',
					`installer: "${installer.config}"`
				)(configText)
			)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, installer.runner)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.deepEqual(
				[drafted.status, ...drafted.lines],
				[0, `migrations/${root}/1_init`],
				"migrate new drafts the first folder"
			)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.deepEqual(
				[applied.status, ...applied.lines],
				[0, `migrations/${root}/1_init applied`],
				"migrate applies it"
			)
			const again = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.deepEqual(
				[again.status, ...again.lines],
				[0, `migrations/${root}/1_init already applied`],
				"a repeat changes nothing"
			)
			if (installer.runner.kind === "installer") {
				yield* refusals(checkoutRoot, dir, member, database, installer.runner)
			}
			const checked = yield* run(["check", "grizzle.config.ts"])
			assert.equal(checked.status, 0, `check: ${Arr.join(checked.lines, "; ")}`)
			const goldenFile = `${checkoutRoot}/test/fixtures/next-gate/golden.json`
			const goldenText = yield* fs.readFileString(goldenFile)
			const golden = jsonOf(goldenText, "the golden")
			const answered = yield* node(
				dir,
				clientProgram(goldenFile),
				[],
				member,
				database,
				asSuperuser
			)
			assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
			const answer = jsonOf(
				Arr.last(answered.lines).pipe(Option.getOrElse(() => "")),
				"the client's answer"
			)
			assert.equal(
				canonicalJson(answer),
				canonicalJson(expectedOf(golden)),
				"the golden's write, reads, replay, failures and reads after them"
			)
			const input = at(golden, "input")
			const tables = isObject(input) ? Arr.fromIterable(input.members) : []
			for (const [table, tableRows] of tables) {
				const count = yield* rows(
					member,
					database,
					`SELECT count(*) FROM "TimebackStored"."${table}"`
				)
				assert.deepEqual(
					count,
					[String(itemsOf(tableRows).length)],
					`${table} holds the input's rows alone`
				)
			}
		})
	)

/**
 * An installation planned under plan advice On whose database's sessions load no pg_plan_advice (the test cluster
 * preloads it per session, so the database sets its own session preloads without it): `grizzle migrate`
 * refuses before any folder, printing the ALTER DATABASE the operator runs (GZ0929), and once it is run, migrates.
 */
const adviceRefusal = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-gate-one-advice-" })
			yield* gateProjectAt(checkoutRoot, dir)
			const config = `${dir}/grizzle.config.ts`
			const configText = yield* fs.readFileString(config)
			yield* fs.writeFileString(
				config,
				Str.replace('planAdvice: "off"', 'planAdvice: "on"')(configText)
			)
			yield* rows(
				member,
				database,
				`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_overexplain'`
			)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const statement = `ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
			const refused = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.deepEqual(
				[refused.status, ...refused.lines],
				[
					1,
					`${root} GZ0929 the installation plans under planAdvice "on", but this database's sessions do not load pg_plan_advice: as a superuser, run ${statement}, then migrate again (or state planAdvice: "off")`
				],
				"planned under advice On without the module, migrate refuses before any folder, printing the statement"
			)
			const untouched = yield* rows(
				member,
				database,
				`SELECT count(*) FROM pg_catalog.pg_namespace WHERE nspname = '__grizzle__${root}'`
			)
			assert.deepEqual(untouched, ["0"], "no folder ran")
			yield* rows(member, database, statement)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.deepEqual(
				[applied.status, ...applied.lines],
				[0, `migrations/${root}/1_init applied`],
				"with the module preloaded, migrate applies"
			)
		})
	)

/**
 * Gate one: QTI's media write and reads, drafted, generated, applied and answered on stock PostgreSQL 19, under each
 * installer on a fresh database of its own: the bootstrap superuser, and a managed administrator holding only what
 * PlanetScale gives its default role.
 */
export const gateOneServesTheGoldenOnPostgres = property.exhaust(
	finite((source) =>
		source.draw(element(["Bjorn's golden of QTI's v1 media write, under each installer"]))
	),
	{
		needs: {
			bySuperuser: Database.fresh(empty),
			byManaged: Database.fresh(empty),
			byAdvice: Database.fresh(empty),
			checkout: Checkout.dir
		},
		situations: [],
		check:
			({ bySuperuser, byManaged, byAdvice, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const first = yield* bySuperuser
						yield* dropRoles(first.member, first.name, root)
						yield* sequence(checkoutRoot, first.member, first.name, {
							config: "bootstrapSuperuser",
							runner: asSuperuser
						}).pipe(Effect.ensuring(dropRoles(first.member, first.name, root)))
						const second = yield* byManaged
						yield* dropRoles(second.member, second.name, root)
						yield* Effect.forEach(managedSetup(second.name), (sql) =>
							rows(second.member, second.name, sql)
						)
						yield* sequence(checkoutRoot, second.member, second.name, {
							config: "managedAdministrator",
							runner: { kind: "installer", role: managedRole(second.name), password: "installer" }
						}).pipe(
							Effect.ensuring(
								Effect.forEach(managedReleased(second.name), (sql) =>
									rows(second.member, second.name, sql)
								).pipe(
									Effect.andThen(dropRoles(second.member, second.name, root)),
									Effect.andThen(
										Effect.forEach(managedDropped(second.name), (sql) =>
											rows(second.member, second.name, sql)
										)
									)
								)
							)
						)
						const third = yield* byAdvice
						yield* dropRoles(third.member, third.name, root)
						yield* adviceRefusal(checkoutRoot, third.member, third.name).pipe(
							Effect.ensuring(dropRoles(third.member, third.name, root))
						)
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "Bjorn's golden: qti-pie's generated v1 over the same input"
		},
		box: "gate one's QTI project, drafted, generated, applied twice and checked, then the golden's write, reads, replay and failures, under the bootstrap superuser and a PlanetScale-like managed administrator, and refused under plan advice On without pg_plan_advice (GZ0929)",
		kept: [],
		kills: []
	}
)
