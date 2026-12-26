/**
 * A put into a relation one of whose attributes the database fills, on stock PostgreSQL 19, through the engine the
 * Idris gate built. The caller states every attribute but the filled ones; the database fills them on both arms, the
 * row a put inserts and the row it replaces, and a tuple constraint over a filled attribute reads the value it fills.
 *
 * - "the gap": the schema the engine refused (GZ0090, "a put with a database-filled attribute"),
 *   test/fixtures/put-filled/gap: a mutable relation keyed `k` whose `at` is its writing transaction's time, put by a
 *   program that states `k` alone. The command line generates, drafts and migrates it, and its program, called through
 *   the generated module, writes a key's first row, and a later call of that key replaces the row's time and leaves
 *   another key's row as it stands.
 * - "both arms": test/fixtures/put-filled/both-arms, `Seen` written by a put and `SeenControl` by the forms the engine
 *   took before a put could (the keys' stored rows deleted, then each row inserted beside an antijoin), both in one
 *   transaction, so both fill one time. Over generated calls the two relations hold the same rows and refuse alike,
 *   and both equal a model: a row's `at` and `micros` are its last admitted call's transaction time, its digest the
 *   SHA-256 of its note, and a call one of whose rows is due at or after its time is refused whole (23514, naming the
 *   rows' keys), the stored rows unchanged.
 * - "the bound": a put of one row probes the key once and writes one row, O(log n) pages in the relation's n rows. On
 *   2,000 and on 200,000 stored rows the call reads no row by a sequential scan, scans the key's index once and writes
 *   one row, and its shared pages grow by at most two descents (the probe, and the index entry of a row written at a
 *   new place) of the depth the key's B-tree gained.
 *
 * Oracle: a second implementation, the control forms in the put's own transaction; and the specification, the model
 * and the bound.
 *
 * Features: the insert arm, the replace arm, both in one call, a replacement stating the stored values, the tuple
 * constraint refusing on each arm.
 */

import { itemsOf, member as memberAt, parseJson } from "@bjornpagen/grizzle-oracle/json"
import { safeInteger } from "@bjornpagen/grizzle-text/json"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import {
	aimed,
	array,
	constant,
	element,
	finite,
	type Gen,
	subset,
	weighted
} from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import type * as Pg from "pg"
import {
	asSuperuser,
	begin,
	client,
	copied,
	dropRoles,
	grizzle,
	node,
	printedJson,
	query,
	readRole,
	rows
} from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the put-filled test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const emptyBudgetMillis = 30_000

/**
 * The CPU one template build of the both-arms installation may take: its schema generated and drafted by the command
 * line, and its migration's steps applied.
 *
 * @limitKind provisional
 * @owner the put-filled test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of root Lookouts's installation on one member
 * @guards a build that hangs holds a worker without bound
 */
const installationBudgetMillis = 60_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "put-filled-gap",
	content: "an empty database",
	from: Template.cluster,
	budget: emptyBudgetMillis,
	build: () => Effect.void
})

const CREATE_ROLE = regex('^CREATE ROLE "([^"]+)"')
const SQL_FILE = regex("^\\d+\\.sql$")

/** Makes `CREATE ROLE` idempotent, so a role standing on the cluster never fails a template's build. */
const installable = (sql: string): string =>
	Arr.join(
		Arr.map(Str.split(sql, "\n"), (line) => {
			const role = CREATE_ROLE.exec(line)?.[1]
			return role === undefined
				? line
				: `DO $role$ BEGIN IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${role}') THEN ${line} END IF; END $role$;`
		}),
		"\n"
	)

/** The fixture project `name` (test/fixtures/put-filled) in `dir`: its configuration and schema, the checkout's packages. */
const projectAt = Effect.fn("projectAt")(function* (
	checkoutRoot: string,
	dir: string,
	name: string,
	schema: string
) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/put-filled/${name}`
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* copied(`${fixture}/${schema}`, `${dir}/${schema}`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/** The gap's client: `see` called once for each key the arguments name, in order, as the principal `writer`. */
const gapClient = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./gap.schema.g.js"`,
		`const call = (op) => Effect.runPromise(op.pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.sights_app, deploymentId: "put-filled", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
		`const p = G.principal(T.sights_app.roles.writer, {})`,
		`for (const k of process.argv.slice(1)) await call(G.write(T.see, { k: BigInt(k) }, p))`
	],
	"\n"
)

const gapRoot = "Sights"

/** Each stored sighting of the gap's relation: its key and its time, in microseconds since the epoch. */
const sightings = (member: PgMember, database: string) =>
	rows(
		member,
		database,
		`SELECT k, (extract(epoch FROM at) * 1000000)::int8 FROM "${gapRoot}"."Seen" ORDER BY k`
	)

/** The time a row of `sightings` states. */
const timeOf = (row: string | undefined): bigint =>
	BigInt(defined(Str.split(row ?? "", "|")[1], "a sighting's time"))

const gap = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-put-filled-" })
			yield* projectAt(checkoutRoot, dir, "gap", "gap.schema.ts")
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
			const first = yield* node(dir, gapClient, ["1", "2"], member, database, asSuperuser)
			assert.equal(first.status, 0, `the first calls: ${Arr.join(first.lines, "; ")}`)
			const before = yield* sightings(member, database)
			const [between] = yield* rows(
				member,
				database,
				"SELECT (extract(epoch FROM pg_catalog.clock_timestamp()) * 1000000)::int8"
			)
			const again = yield* node(dir, gapClient, ["1"], member, database, asSuperuser)
			assert.equal(again.status, 0, `the later call: ${Arr.join(again.lines, "; ")}`)
			const after = yield* sightings(member, database)
			assert.deepEqual(
				Arr.map(after, (row) => Str.split(row, "|")[0]),
				["1", "2"],
				"each key holds one row"
			)
			const cut = BigInt(defined(between, "the time between the calls"))
			assert.ok(
				timeOf(before[0]) <= cut && timeOf(before[1]) <= cut,
				"the first calls filled each key's time, their own"
			)
			assert.ok(timeOf(after[0]) >= cut, "the later call replaced its key's time with its own")
			assert.equal(after[1], before[1], "the later call left the other key's row as it stood")
		})
	)

/** The gap's schema generates, migrates, and fills its time on both arms of its put. */
export const thePutTheEngineRefusedFillsItsTimeOnBothArms = property.exhaust(
	finite((source) => source.draw(element(["two keys seen, then one seen again"]))),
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
						yield* dropRoles(clone.member, clone.name, gapRoot)
						yield* gap(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, gapRoot))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "a put's caller states every attribute but the filled ones, and the database fills them on both arms"
		},
		box: "the gap's schema: one key written, another written, the first written again",
		kept: [],
		kills: []
	}
)

const root = "Lookouts"

const programNames = ["firstControl", "forgetControl", "see"] as const

/** Each program of the both-arms installation's call statement, as its generated module states it. */
const programPrinter = Arr.join(
	[
		`import * as T from "./lookouts.schema.g.js"`,
		`console.log(JSON.stringify(Object.fromEntries(process.argv.slice(1).map((n) => [n, T[n].calls.writer.statement.text]))))`
	],
	"\n"
)

/**
 * The both-arms installation, and beside it each program's call statement (public.program, by the program's name):
 * the schema generated and drafted by the command line, its migration's steps applied in their order.
 */
const installation = Template.database({
	declaredIn: import.meta,
	name: "put-filled",
	content:
		"the both-arms installation (test/fixtures/put-filled/both-arms) and its programs' call statements",
	from: Template.cluster,
	budget: installationBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-put-filled-" })
			yield* projectAt(repoRoot, dir, "both-arms", "lookouts.schema.ts")
			for (const argv of [
				["generate", "grizzle.config.ts"],
				["migrate", "new", "grizzle.config.ts", "init"]
			]) {
				const ran = yield* grizzle(repoRoot, dir, argv, target.member, target.name, asSuperuser)
				assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`)
			}
			const steps = `${dir}/migrations/${root}/1_init`
			const admin = yield* client(target.member, target.name)
			for (const name of Arr.sort(
				Arr.filter(yield* fs.readDirectory(steps), (file) => SQL_FILE.test(file)),
				Order.String
			)) {
				const sql = yield* fs.readFileString(`${steps}/${name}`)
				yield* Effect.promise(() => admin.query(installable(sql)))
			}
			const printed = yield* node(
				dir,
				programPrinter,
				programNames,
				target.member,
				target.name,
				asSuperuser
			)
			assert.equal(printed.status, 0, `the programs: ${Arr.join(printed.lines, "; ")}`)
			const statements = printedJson(printed)
			yield* query(
				admin,
				"CREATE TABLE public.program (name text PRIMARY KEY, statement text NOT NULL)"
			)
			for (const name of programNames) {
				const statement = memberAt(statements, name).pipe(
					Option.filter((v): v is string => typeof v === "string"),
					Option.getOrElse(() => assert.fail(`the program ${name}'s statement`))
				)
				yield* Effect.promise(() =>
					admin.query({
						text: "INSERT INTO public.program (name, statement) VALUES ($1, $2)",
						values: [name, statement]
					})
				)
			}
		}).pipe(Effect.scoped, Effect.orDie)
})

/** Each program's call statement, one parameter its rows: the installation's, read from its clone. */
const programsOf = (c: Pg.Client) =>
	Effect.map(query(c, "SELECT statement FROM public.program ORDER BY name"), (statements) => ({
		firstControl: defined(statements[0], "firstControl's statement"),
		forgetControl: defined(statements[1], "forgetControl's statement"),
		see: defined(statements[2], "see's statement")
	}))

/** A sighting as its caller states it: its key, its note and when it is due. */
interface Sighting {
	readonly k: number
	readonly note: string
	readonly due: string
}

/** One call's rows, no key twice. */
type Call = ReadonlyArray<Sighting>

const keys = [1, 2, 3] as const

/** Notes of each width a note has: empty, ASCII, two bytes a character, and the heading's 32 bytes whole. */
const notes = ["", "fox", "éclair", Str.repeat(32)("x")] as const

/** Times before any call's. */
const past = ["2000-01-01 00:00:00+00", "2020-02-29 12:00:00+00"] as const

/** A time after every call's: a row due then breaks the tuple constraint, `due` before `at`. */
const ahead = "2999-12-31 00:00:00+00"

const noteGen: Gen<string> = element(notes)
const pastGen: Gen<string> = element(past)
const dueGen: Gen<string> = weighted([
	[4, pastGen],
	[1, constant(ahead)]
])

const callGen: Gen<Call> = (s) =>
	Arr.map(s.draw(subset(keys, { min: 1, max: keys.length })), (k) => ({
		k,
		note: s.draw(noteGen),
		due: s.draw(dueGen)
	}))

type Feature =
	| "the insert arm"
	| "the replace arm"
	| "both arms in one call"
	| "a replacement stating the stored values"
	| "the constraint refuses on the insert arm"
	| "the constraint refuses on the replace arm"

/**
 * A case's calls: up to four, the longest history of one key the features name (its insert, a replacement, a refusal
 * on the stored row, a replacement after the refusal).
 */
const callsGen: Gen<ReadonlyArray<Call>> = array(callGen, { min: 1, max: 4 })

const aimedCalls = aimed<ReadonlyArray<Call>, Feature>(callsGen, {
	"the insert arm": (s) => [[{ k: 1, note: s.draw(noteGen), due: s.draw(pastGen) }]],
	"the replace arm": (s) => [
		[{ k: 1, note: s.draw(noteGen), due: s.draw(pastGen) }],
		[{ k: 1, note: s.draw(noteGen), due: s.draw(pastGen) }]
	],
	"both arms in one call": (s) => [
		[{ k: 1, note: s.draw(noteGen), due: s.draw(pastGen) }],
		[
			{ k: 1, note: s.draw(noteGen), due: s.draw(pastGen) },
			{ k: 2, note: s.draw(noteGen), due: s.draw(pastGen) }
		]
	],
	"a replacement stating the stored values": (s) => {
		const row = { k: 1, note: s.draw(noteGen), due: s.draw(pastGen) }
		return [[row], [row]]
	},
	"the constraint refuses on the insert arm": (s) => [
		[{ k: 1, note: s.draw(noteGen), due: ahead }]
	],
	"the constraint refuses on the replace arm": (s) => [
		[{ k: 1, note: s.draw(noteGen), due: s.draw(pastGen) }],
		[{ k: 1, note: s.draw(noteGen), due: ahead }]
	]
})

/**
 * Rows as PostgreSQL's text of an array of composites, each field quoted: the fields are the dictionaries' and digits,
 * none holding a quote or a backslash.
 */
const arrayText = (items: ReadonlyArray<ReadonlyArray<string>>): string =>
	`{${Arr.join(
		Arr.map(
			items,
			(fields) =>
				`"(${Arr.join(
					Arr.map(fields, (field) => `\\"${field}\\"`),
					","
				)})"`
		),
		","
	)}}`

/** A call's rows as the put's and the insert's parameter: each row's attributes in its heading's order, by name. */
const rowsText = (call: Call): string =>
	arrayText(Arr.map(call, (row) => [row.due, String(row.k), row.note]))

/** A call's keys as the delete's parameter. */
const keysText = (call: Call): string => arrayText(Arr.map(call, (row) => [String(row.k)]))

/** One call of a program's statement with `argument` its parameter: "ok", or its refusal's SQLSTATE and detail. */
const outcomeOf = (c: Pg.Client, statement: string, argument: string) =>
	Effect.promise(() =>
		c.query({ text: statement, values: [argument] }).then(
			() => "ok",
			(e: unknown) =>
				typeof e === "object" && e !== null && "code" in e && "detail" in e
					? `${String(e.code)} ${String(e.detail)}`
					: "unknown"
		)
	)

/** A relation's rows by key: each attribute, the times as text and the digest in hexadecimal. */
const held = (c: Pg.Client, relation: string) =>
	query(
		c,
		`SELECT k, note, pg_catalog.to_char(due AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS"+00"'), at::text, micros, pg_catalog.encode(digest, 'hex') FROM "${root}"."${relation}" ORDER BY k`
	)

/** node:crypto, the platform's OpenSSL. */
const nodeCrypto = process.getBuiltinModule("node:crypto")

/** A stored row as the model holds it: what its caller stated, and its call's time twice. */
interface Stored {
	readonly note: string
	readonly due: string
	readonly at: string
	readonly micros: string
}

/** The model's rows as `held` reads a relation's. */
const modelled = (model: ReadonlyMap<number, Stored>): Array<string> =>
	Arr.flatMap(keys, (k) => {
		const row = model.get(k)
		return row === undefined
			? []
			: [
					Arr.join(
						[
							String(k),
							row.note,
							row.due,
							row.at,
							row.micros,
							nodeCrypto.createHash("sha256").update(row.note, "utf8").digest("hex")
						],
						"|"
					)
				]
	})

/** A put equals its control forms and the model, call by call, on both arms and where the constraint refuses. */
export const aPutFillsWhatItsControlFormsFill = property.explore(aimedCalls, {
	needs: { db: Database.fresh(installation) },
	check:
		({ db }, c: Case<Feature>) =>
		(calls: ReadonlyArray<Call>) =>
			Effect.scoped(
				Effect.gen(function* () {
					const clone = yield* db
					const pg = yield* client(clone.member, clone.name)
					const programs = yield* programsOf(pg)
					const role = yield* readRole(pg, root)
					const model = new Map<number, Stored>()
					for (const call of calls) {
						const refused = Arr.filter(call, (row) => row.due === ahead)
						const stored = Arr.filter(call, (row) => model.has(row.k))
						if (Arr.isReadonlyArrayNonEmpty(refused)) {
							c.note(
								Arr.some(refused, (row) => model.has(row.k))
									? "the constraint refuses on the replace arm"
									: "the constraint refuses on the insert arm"
							)
						} else {
							if (stored.length < call.length) {
								c.note("the insert arm")
							}
							if (Arr.isReadonlyArrayNonEmpty(stored)) {
								c.note("the replace arm")
								if (stored.length < call.length) {
									c.note("both arms in one call")
								}
								if (
									Arr.some(stored, (row) => {
										const was = model.get(row.k)
										return was !== undefined && was.note === row.note && was.due === row.due
									})
								) {
									c.note("a replacement stating the stored values")
								}
							}
						}
						const expected = Arr.isReadonlyArrayNonEmpty(refused)
							? `23514 {${Arr.join(
									Arr.map(refused, (row) => `(${String(row.k)})`),
									","
								)}}`
							: "ok"

						yield* begin(pg, role)
						const [now] = yield* query(pg, "SELECT pg_catalog.now()::text")
						const [epoch] = yield* query(
							pg,
							"SELECT (extract(epoch FROM pg_catalog.now()) * 1000000)::int8"
						)
						const at = defined(now, "the call's time")
						const micros = defined(epoch, "the call's time in microseconds")
						yield* query(pg, "SAVEPOINT put")
						const put = yield* outcomeOf(pg, programs.see, rowsText(call))
						if (put !== "ok") {
							yield* query(pg, "ROLLBACK TO SAVEPOINT put")
						}
						yield* query(pg, "SAVEPOINT control")
						const forgot = yield* outcomeOf(pg, programs.forgetControl, keysText(call))
						const control =
							forgot === "ok" ? yield* outcomeOf(pg, programs.firstControl, rowsText(call)) : forgot
						if (control !== "ok") {
							yield* query(pg, "ROLLBACK TO SAVEPOINT control")
						}
						yield* query(pg, "COMMIT")

						if (expected === "ok") {
							for (const row of call) {
								model.set(row.k, { note: row.note, due: row.due, at, micros })
							}
						}
						assert.equal(put, expected, "the put is admitted, or refused naming its rows' keys")
						assert.equal(control, put, "the control forms answer as the put does")
						const seen = yield* held(pg, "Seen")
						assert.deepEqual(
							seen,
							modelled(model),
							"each row holds its last admitted call's values, its time filled on both arms"
						)
						assert.deepEqual(
							yield* held(pg, "SeenControl"),
							seen,
							"the control forms hold the rows the put holds"
						)
					}
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "a delete of the keys' stored rows, then an insert beside an antijoin, in the put's transaction; and a model of the rows"
	},
	kept: [],
	kills: []
})

/**
 * Rows the relation holds when its put's pages are first measured: an int8 key's leaf page holds some 400 entries, so
 * the key's B-tree is a root over several leaves.
 */
const few = 2_000

/**
 * Rows the relation holds when its put's pages are measured again, as the watch append's budget measures
 * (test/pg/watch/budget.test.ts): more leaves than one root page points at, so the key's B-tree is a level deeper
 * than over `few`, and a plan reading the relation's rows would touch far more pages than the bound allows.
 */
const many = 200_000

/**
 * The descents of the key's B-tree one row's put makes at most: the probe that finds whether the key is stored
 * (INSERT ... ON CONFLICT probes its arbiter index once a row), and the insertion of the index entry of a row written
 * at a new place (a new key's row, or a replacement that left its page).
 */
const descentsAtMost = 2

/** What one call of the put did to the relation it writes: the shared pages it touched and the relation's counters. */
interface Cost {
	readonly pages: number
	readonly sequentialScans: number
	readonly indexScans: number
	readonly written: number
}

/** The relation's counters in this session: sequential scans, index scans, and rows inserted, updated and deleted. */
const counters = (c: Pg.Client) =>
	Effect.map(
		query(
			c,
			`SELECT seq_scan, idx_scan, n_tup_ins + n_tup_upd + n_tup_del FROM pg_catalog.pg_stat_xact_user_tables WHERE relid = '"${root}"."Seen"'::regclass`
		),
		(found) =>
			Arr.map(Str.split(defined(found[0], "the relation's counters"), "|"), (cell) => Number(cell))
	)

/** The shared pages an EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) document's statement touched as it ran. */
const pagesOf = (text: string): number => {
	const plan = parseJson(text).pipe(
		Option.flatMap((doc) => Arr.head(itemsOf(doc))),
		Option.flatMap((top) => memberAt(top, "Plan")),
		Option.getOrElse(() => assert.fail(`no plan: ${text}`))
	)
	const blocks = (key: string): number =>
		memberAt(plan, key).pipe(
			Option.flatMapNullishOr(safeInteger),
			Option.getOrElse(() => assert.fail(`the plan states no ${key}`))
		)
	return blocks("Shared Hit Blocks") + blocks("Shared Read Blocks")
}

/** One call of the prepared put with `call`'s rows as the read role, measured. */
const costOf = (c: Pg.Client, role: string, call: Call) =>
	Effect.gen(function* () {
		yield* query(c, "BEGIN")
		const before = yield* counters(c)
		yield* query(c, `SET LOCAL ROLE "${role}"`)
		yield* query(c, "SELECT set_config('grizzle_r.claims', '{}', true)")
		const [plan] = yield* query(
			c,
			`EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, FORMAT JSON) EXECUTE see('${rowsText(call)}')`
		)
		yield* query(c, "RESET ROLE")
		const after = yield* counters(c)
		yield* query(c, "COMMIT")
		const grown = (at: number): number => (after[at] ?? 0) - (before[at] ?? 0)
		const cost: Cost = {
			pages: pagesOf(defined(plan, "the put's plan")),
			sequentialScans: grown(0),
			indexScans: grown(1),
			written: grown(2)
		}
		return cost
	})

const arms = ["a new key", "a stored key"] as const

/** The put's cost on `few` and on `many` stored rows, and the depth of the key's B-tree at each. */
export const aPutProbesItsKeyOnceAndWritesOneRow = property.exhaust(
	finite((source) => source.draw(element(arms))),
	{
		needs: { db: Database.fresh(installation) },
		situations: [],
		check:
			({ db }) =>
			(arm) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const pg = yield* client(clone.member, clone.name)
						const programs = yield* programsOf(pg)
						const role = yield* readRole(pg, root)
						yield* query(pg, "CREATE EXTENSION IF NOT EXISTS pageinspect")
						const [inspect] = yield* query(
							pg,
							"SELECT quote_ident(extnamespace::regnamespace::text) FROM pg_extension WHERE extname = 'pageinspect'"
						)
						yield* query(pg, `PREPARE see AS ${programs.see}`)
						const measuredAt = (from: number, to: number) =>
							Effect.gen(function* () {
								yield* query(
									pg,
									`INSERT INTO "${root}"."Seen" (at, due, k, micros, note) SELECT pg_catalog.now(), '${past[0]}', 2 * g, 0, 'stored' FROM generate_series(${String(from)}, ${String(to)}) g`
								)
								yield* query(pg, `VACUUM (ANALYZE) "${root}"."Seen"`)
								const key = (offset: number): Call => [
									{ k: to + offset, note: "fox", due: past[0] }
								]
								yield* costOf(pg, role, key(arm === "a new key" ? -1 : -2))
								const cost = yield* costOf(pg, role, key(arm === "a new key" ? 1 : 0))
								const [depth] = yield* query(
									pg,
									`SELECT (${inspect ?? ""}.bt_metap((SELECT indexrelid::regclass::text FROM pg_catalog.pg_index WHERE indrelid = '"${root}"."Seen"'::regclass AND indisprimary))).level`
								)
								return { cost, depth: Number(depth) }
							})
						const onFew = yield* measuredAt(1, few)
						const onMany = yield* measuredAt(few + 1, many)
						for (const [stored, { cost }] of [
							[few, onFew],
							[many, onMany]
						] as const) {
							assert.deepEqual(
								{
									sequentialScans: cost.sequentialScans,
									indexScans: cost.indexScans,
									written: cost.written
								},
								{ sequentialScans: 0, indexScans: 1, written: 1 },
								`on ${String(stored)} stored rows the put scans no row, probes its key once and writes one row`
							)
						}
						assert.ok(
							onMany.depth > onFew.depth,
							`the key's B-tree is deeper over ${String(many)} rows (${String(onMany.depth)}) than over ${String(few)} (${String(onFew.depth)})`
						)
						assert.ok(
							onMany.cost.pages - onFew.cost.pages <= descentsAtMost * (onMany.depth - onFew.depth),
							`the put's pages grow only by its descents of the added depth: ${String(onFew.cost.pages)} on ${String(few)} rows (depth ${String(onFew.depth)}), ${String(onMany.cost.pages)} on ${String(many)} (depth ${String(onMany.depth)})`
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "the bound: one probe of the key and one row written, pages within two descents of the B-tree's added depth"
		},
		box: "a put of one row, of a new key and of a stored key, on 2,000 and on 200,000 stored rows",
		kept: [],
		kills: []
	}
)
