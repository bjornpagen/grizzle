/**
 * Every row of Migrate's lock and rewrite table (compiler/ddl Grizzle.Migrate.Axioms) on stock PostgreSQL 19: each
 * statement kind's probe as `grizzle-ddl-test probes` prints it (compiler/ddl/test/golden/migrate.probes.json, which the
 * gate's run of grizzle-ddl-test holds equal to the print), run on a fresh database of its own. Each probe states its
 * fixture and setup, its statement, the relation locks its row says the statement takes and the tables it says the
 * statement rewrites:
 *
 * - `sameTransaction`: the statement runs in a transaction, which then reads its own `pg_locks` rows; each named table
 *   holds its row's mode and nothing stronger, and no other table or view of the fixture is locked beyond ACCESS SHARE.
 * - `whileWaiting` (a statement that runs outside a transaction): a holder locks `probe_t` in its mode, the statement
 *   waits on it, and a third session reads the waiting backend's locks: the granted ones as above, none waiting on a
 *   relation.
 * - Each fixture table's `relfilenode` before the statement and after its COMMIT changes exactly for the tables the row
 *   says it rewrites.
 * - A `counterexample` probe runs again on a database of its own, the counterexample's rows written before the setup:
 *   the statement fails with the row's SQLSTATE exactly when it reads the rows, and completes (`00000`) when it does not.
 *
 * Oracle: each statement kind's row, Grizzle.Migrate.Axioms.axiomOf, as MigrateProbes prints it.
 *
 * Features: the lock and rewrite table.
 */

import { isArray, isObject, type Json, readJson, safeInteger } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	Effect,
	Fiber,
	FileSystem,
	Option,
	Order,
	Ref,
	Scope,
	String as Str
} from "effect"
import * as Pg from "pg"

/** What `grizzle-ddl-test probes` prints, as the checkout holds it. */
const golden = new URL("../../../compiler/ddl/test/golden/migrate.probes.json", import.meta.url)
	.pathname

/** How a probe reads its statement's locks. */
type Observe =
	| { readonly kind: "sameTransaction" }
	| { readonly kind: "whileWaiting"; readonly holder: string }

/** How a probe shows what its statement costs on the rows of `probe_t`. */
type Cost =
	| { readonly kind: "relfilenode" }
	| {
			readonly kind: "counterexample"
			readonly rows: ReadonlyArray<string>
			readonly sqlstate: string
	  }

/** One relation lock a row states. */
interface Lock {
	readonly relation: string
	readonly mode: string
}

/** One statement kind's probe (MigrateProbes.probeJson). */
interface Probe {
	readonly op: number
	readonly fixture: ReadonlyArray<string>
	readonly setup: ReadonlyArray<string>
	readonly statement: string
	readonly observe: Observe
	readonly cost: Cost
	readonly locks: ReadonlyArray<Lock>
	readonly rewrites: ReadonlyArray<string>
	readonly teardown: ReadonlyArray<string>
}

const memberOf = (value: Json, key: string): Json => {
	const found = isObject(value) ? value.members.get(key) : undefined
	assert.ok(found !== undefined, `${golden} holds no ${key}`)
	return found
}

const textOf = (value: Json, key: string): string => {
	const found = memberOf(value, key)
	assert.ok(typeof found === "string", `${golden} holds ${key} as no text`)
	return found
}

const itemsOf = (value: Json, key: string): ReadonlyArray<Json> => {
	const found = memberOf(value, key)
	assert.ok(isArray(found), `${golden} holds ${key} as no list`)
	return found.items
}

const textsOf = (value: Json, key: string): ReadonlyArray<string> =>
	Arr.map(itemsOf(value, key), (item) => {
		assert.ok(typeof item === "string", `${golden} holds an item of ${key} as no text`)
		return item
	})

const observeOf = (value: Json): Observe =>
	textOf(value, "kind") === "whileWaiting"
		? { kind: "whileWaiting", holder: textOf(value, "holder") }
		: { kind: "sameTransaction" }

const costOf = (value: Json): Cost =>
	textOf(value, "kind") === "counterexample"
		? { kind: "counterexample", rows: textsOf(value, "rows"), sqlstate: textOf(value, "sqlstate") }
		: { kind: "relfilenode" }

const probeOf = (value: Json): Probe => {
	const expected = memberOf(value, "expected")
	return {
		op: safeInteger(memberOf(value, "op")) ?? -1,
		fixture: textsOf(value, "fixture"),
		setup: textsOf(value, "setup"),
		statement: textOf(value, "statement"),
		observe: observeOf(memberOf(value, "observe")),
		cost: costOf(memberOf(value, "cost")),
		locks: Arr.map(itemsOf(expected, "locks"), (lock) => ({
			relation: textOf(lock, "relation"),
			mode: textOf(lock, "mode")
		})),
		rewrites: textsOf(expected, "rewrites"),
		teardown: textsOf(value, "teardown")
	}
}

const probes: Effect.Effect<ReadonlyArray<Probe>, never, FileSystem.FileSystem> = Effect.gen(
	function* () {
		const fs = yield* FileSystem.FileSystem
		const text = yield* Effect.orDie(fs.readFileString(golden))
		const read = readJson(text)
		assert.ok(read.tag === "Read", `${golden} holds no JSON`)
		assert.ok(isArray(read.value), `${golden} holds no list`)
		return Arr.map(read.value.items, probeOf)
	}
)

/** Each lock mode, as `pg_locks.mode` names it, with the modes it conflicts with (PostgreSQL's table lock conflict table). */
const conflicts: ReadonlyMap<string, ReadonlyArray<string>> = new Map([
	["AccessShareLock", ["AccessExclusiveLock"]],
	["RowShareLock", ["ExclusiveLock", "AccessExclusiveLock"]],
	[
		"RowExclusiveLock",
		["ShareLock", "ShareRowExclusiveLock", "ExclusiveLock", "AccessExclusiveLock"]
	],
	[
		"ShareUpdateExclusiveLock",
		[
			"ShareUpdateExclusiveLock",
			"ShareLock",
			"ShareRowExclusiveLock",
			"ExclusiveLock",
			"AccessExclusiveLock"
		]
	],
	[
		"ShareLock",
		[
			"RowExclusiveLock",
			"ShareUpdateExclusiveLock",
			"ShareRowExclusiveLock",
			"ExclusiveLock",
			"AccessExclusiveLock"
		]
	],
	[
		"ShareRowExclusiveLock",
		[
			"RowExclusiveLock",
			"ShareUpdateExclusiveLock",
			"ShareLock",
			"ShareRowExclusiveLock",
			"ExclusiveLock",
			"AccessExclusiveLock"
		]
	],
	[
		"ExclusiveLock",
		[
			"RowShareLock",
			"RowExclusiveLock",
			"ShareUpdateExclusiveLock",
			"ShareLock",
			"ShareRowExclusiveLock",
			"ExclusiveLock",
			"AccessExclusiveLock"
		]
	],
	[
		"AccessExclusiveLock",
		[
			"AccessShareLock",
			"RowShareLock",
			"RowExclusiveLock",
			"ShareUpdateExclusiveLock",
			"ShareLock",
			"ShareRowExclusiveLock",
			"ExclusiveLock",
			"AccessExclusiveLock"
		]
	]
])

const conflictsOf = (mode: string): ReadonlyArray<string> => {
	const found = conflicts.get(mode)
	assert.ok(found !== undefined, `no lock mode ${mode}`)
	return found
}

/** Whether holding `stronger` blocks everything holding `weaker` blocks. */
const covers = (stronger: string, weaker: string): boolean =>
	Arr.every(conflictsOf(weaker), (mode) => conflictsOf(stronger).includes(mode))

/** A mode as LOCK TABLE spells it. */
const lockTableMode = (mode: string): string => {
	const spelled = new Map([
		["AccessShareLock", "ACCESS SHARE"],
		["RowShareLock", "ROW SHARE"],
		["RowExclusiveLock", "ROW EXCLUSIVE"],
		["ShareUpdateExclusiveLock", "SHARE UPDATE EXCLUSIVE"],
		["ShareLock", "SHARE"],
		["ShareRowExclusiveLock", "SHARE ROW EXCLUSIVE"],
		["ExclusiveLock", "EXCLUSIVE"],
		["AccessExclusiveLock", "ACCESS EXCLUSIVE"]
	]).get(mode)
	assert.ok(spelled !== undefined, `no lock mode ${mode}`)
	return spelled
}

/**
 * The CPU a worker may spend opening the empty template every probe's database clones.
 *
 * @limitKind provisional
 * @owner the lock probes' test (test/pg/migrate)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

/** An empty database: what each probe's own database is made beside. */
const empty = Template.database({
	declaredIn: import.meta,
	name: "lock-probes",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const superuser = (member: PgMember, database: string): Pg.ClientConfig => ({
	host: member.socket,
	port: member.port,
	user: bootstrapSuperuser(),
	database,
	types: { getTypeParser: () => (text: string) => text }
})

const session = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client(superuser(member, database))
			return client.connect().then(() => client)
		}),
		(client) => Effect.promise(() => client.end())
	)

const codeOf = (error: unknown): string =>
	typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
		? error.code
		: `not a server error: ${String(error)}`

/** What a statement did: its rows, each cell as its text, or the SQLSTATE it failed with. */
type Done =
	| { readonly kind: "rows"; readonly rows: ReadonlyArray<ReadonlyArray<string>> }
	| { readonly kind: "failed"; readonly sqlstate: string }

/** One statement by the simple protocol, as `grizzle migrate` sends a folder's statements. */
const ran = (client: Pg.Client, sql: string): Effect.Effect<Done> =>
	Effect.promise(() =>
		client.query({ text: sql, rowMode: "array" }).then(
			(result): Done => ({
				kind: "rows",
				rows: Arr.map(result.rows, (row: ReadonlyArray<unknown>) =>
					Arr.map(row, (cell) => String(cell))
				)
			}),
			(error: unknown): Done => ({ kind: "failed", sqlstate: codeOf(error) })
		)
	)

/** The rows of a statement that must complete. */
const rowsOf = (
	client: Pg.Client,
	sql: string,
	what: string
): Effect.Effect<ReadonlyArray<ReadonlyArray<string>>> =>
	Effect.map(ran(client, sql), (done) => {
		assert.ok(
			done.kind === "rows",
			`${what}: ${sql} fails ${done.kind === "failed" ? done.sqlstate : ""}`
		)
		return done.rows
	})

const completes = (
	client: Pg.Client,
	sqls: ReadonlyArray<string>,
	what: string
): Effect.Effect<void> =>
	Effect.forEach(sqls, (sql) => rowsOf(client, sql, what), { discard: true })

/** One relation of the database's own schemas: its OID, schema-qualified name, kind and file node. */
interface Relation {
	readonly oid: string
	readonly name: string
	readonly kind: string
	readonly node: string
}

/** A relation a row names (the fixture's, in `public`), schema-qualified. */
const qualified = (name: string): string => `public.${name}`

/** Every relation of every schema the database's own objects stand in: no system schema, no name filter. */
const relations = (client: Pg.Client, what: string): Effect.Effect<ReadonlyArray<Relation>> =>
	Effect.map(
		rowsOf(
			client,
			"SELECT c.oid::text, n.nspname::text || '.' || c.relname::text, c.relkind::text, c.relfilenode::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg\\_toast%' AND n.nspname NOT LIKE 'pg\\_temp%'",
			what
		),
		(rows) =>
			Arr.map(rows, ([oid, name, kind, node]) => ({
				oid: oid ?? "",
				name: name ?? "",
				kind: kind ?? "",
				node: node ?? ""
			}))
	)

/** A relation lock a backend holds or waits for. */
interface Held {
	readonly oid: string
	readonly mode: string
	readonly granted: boolean
}

const heldBy = (client: Pg.Client, pid: string, what: string): Effect.Effect<ReadonlyArray<Held>> =>
	Effect.map(
		rowsOf(
			client,
			`SELECT relation::text, mode, granted::text FROM pg_catalog.pg_locks WHERE pid = ${pid} AND locktype = 'relation' AND database = (SELECT oid FROM pg_catalog.pg_database WHERE datname = pg_catalog.current_database())`,
			what
		),
		(rows) =>
			Arr.map(rows, ([oid, mode, granted]) => ({
				oid: oid ?? "",
				mode: mode ?? "",
				granted: granted === "true"
			}))
	)

const pidOf = (client: Pg.Client, what: string): Effect.Effect<string> =>
	Effect.map(
		rowsOf(client, "SELECT pg_catalog.pg_backend_pid()::text", what),
		(rows) => rows[0]?.[0] ?? ""
	)

/** The OID of the relation `public.<name>` now, as `client` sees it. */
const oidNamed = (
	client: Pg.Client,
	name: string,
	what: string
): Effect.Effect<Option.Option<string>> =>
	Effect.map(
		rowsOf(client, `SELECT pg_catalog.to_regclass('${qualified(name)}')::oid::text`, what),
		(rows) => Option.flatMap(Arr.head(rows), Arr.head)
	)

/** The kinds of relation a probe's lock check ranges over: tables and views (an index or a sequence follows its table). */
const lockable = (kind: string): boolean => ["r", "p", "v", "m", "f"].includes(kind)

/** What a probe's locks break of its row: one line per mismatch. */
const lockFaults = (
	probe: Probe,
	before: ReadonlyArray<Relation>,
	named: ReadonlyMap<string, string>,
	held: ReadonlyArray<Held>
): ReadonlyArray<string> => {
	const modesOn = (oid: string) =>
		Arr.map(
			Arr.filter(held, (h) => h.granted && h.oid === oid),
			(h) => h.mode
		)
	const stated = Arr.flatMap(probe.locks, (lock) => {
		const oid = named.get(lock.relation) ?? ""
		const modes = modesOn(oid)
		return modes.includes(lock.mode) && Arr.every(modes, (mode) => covers(lock.mode, mode))
			? []
			: [`${lock.relation} holds [${Arr.join(modes, ", ")}], its row ${lock.mode}`]
	})
	const namedOids = Arr.fromIterable(named.values())
	const others = Arr.flatMap(
		Arr.filter(before, (r: Relation) => lockable(r.kind) && !namedOids.includes(r.oid)),
		(r: Relation) => {
			const modes = modesOn(r.oid)
			return Arr.every(modes, (mode) => covers("AccessShareLock", mode))
				? []
				: [`${r.name}, named by no row, holds [${Arr.join(modes, ", ")}]`]
		}
	)
	const waiting = Arr.map(
		Arr.filter(held, (h) => !h.granted),
		(h) => `waits for ${h.mode} on relation ${h.oid}`
	)
	return [...stated, ...others, ...waiting]
}

/** What a probe's file nodes break of its row: the tables it rewrote against the ones its row states. */
const rewriteFaults = (
	probe: Probe,
	before: ReadonlyArray<Relation>,
	after: ReadonlyArray<Relation>
): ReadonlyArray<string> => {
	const rewritten = Arr.sort(
		Arr.map(
			Arr.filter(
				before,
				(r) =>
					(r.kind === "r" || r.kind === "m") &&
					Arr.some(after, (a) => a.oid === r.oid && a.node !== r.node)
			),
			(r) => r.name
		),
		Order.String
	)
	const stated = Arr.sort(Arr.map(probe.rewrites, qualified), Order.String)
	return Arr.makeEquivalence(Str.Equivalence)(rewritten, stated)
		? []
		: [`rewrote [${Arr.join(rewritten, ", ")}], its row [${Arr.join(stated, ", ")}]`]
}

/** The OID of each relation the row names: as it stood before the statement where it did, else as it stands after. */
const namedOids = (
	client: Pg.Client,
	probe: Probe,
	before: ReadonlyArray<Relation>,
	what: string
): Effect.Effect<ReadonlyMap<string, string>> =>
	Effect.map(
		Effect.forEach(probe.locks, (lock) => {
			const stood = Arr.findFirst(before, (r) => r.name === qualified(lock.relation))
			return Option.isSome(stood)
				? Effect.succeed([lock.relation, stood.value.oid] as const)
				: Effect.map(
						oidNamed(client, lock.relation, what),
						(oid) => [lock.relation, Option.getOrElse(oid, () => "")] as const
					)
		}),
		(pairs) => new Map(pairs)
	)

/** Whether backend `pid` waits on a lock, read by `observer` until it does or its statement ends. */
const waits = (
	observer: Pg.Client,
	pid: string,
	ended: Ref.Ref<boolean>,
	what: string
): Effect.Effect<boolean> =>
	awaitFact(
		Effect.gen(function* () {
			const rows = yield* rowsOf(
				observer,
				`SELECT (wait_event_type = 'Lock')::text FROM pg_catalog.pg_stat_activity WHERE pid = ${pid}`,
				what
			)
			const over = yield* Ref.get(ended)
			return rows[0]?.[0] === "true" ? Option.some(true) : over ? Option.some(false) : Option.none()
		})
	)

/** The lock run of a probe on `database`: its faults. */
const lockRun = (
	member: PgMember,
	database: string,
	probe: Probe,
	what: string
): Effect.Effect<ReadonlyArray<string>> =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* session(member, database)
			yield* completes(c, [...probe.fixture, ...probe.setup], `${what}: setup`)
			const before = yield* relations(c, what)
			switch (probe.observe.kind) {
				case "sameTransaction": {
					yield* completes(c, ["BEGIN"], what)
					const done = yield* ran(c, probe.statement)
					if (done.kind === "failed") {
						return [`the statement fails ${done.sqlstate}`]
					}
					const pid = yield* pidOf(c, what)
					const held = yield* heldBy(c, pid, what)
					const named = yield* namedOids(c, probe, before, what)
					yield* completes(c, ["COMMIT"], what)
					const after = yield* relations(c, what)
					return [...lockFaults(probe, before, named, held), ...rewriteFaults(probe, before, after)]
				}
				case "whileWaiting": {
					const holding = [
						"BEGIN",
						`LOCK TABLE probe_t IN ${lockTableMode(probe.observe.holder)} MODE`
					]
					const first = yield* session(member, database)
					const observer = yield* session(member, database)
					yield* completes(first, holding, what)
					const pid = yield* pidOf(c, what)
					const ended = yield* Ref.make(false)
					const fiber = yield* Effect.forkScoped(
						ran(c, probe.statement).pipe(Effect.tap(() => Ref.set(ended, true)))
					)
					/**
					 * Every phase of a statement that runs over several transactions: at each wait, its locks are read, a next
					 * holder takes the holder's lock before the current one commits, so the statement's next phase waits again
					 * (and a stronger lock it takes on probe_t waits on that holder, which the check reads as a fault).
					 */
					const phases = (
						holder: Pg.Client,
						seen: ReadonlyArray<Held>,
						waitedAny: boolean
					): Effect.Effect<
						{ readonly held: ReadonlyArray<Held>; readonly waited: boolean },
						never,
						Scope.Scope
					> =>
						Effect.gen(function* () {
							const waiting = yield* waits(observer, pid, ended, what)
							if (!waiting) {
								yield* completes(holder, ["COMMIT"], what)
								return { held: seen, waited: waitedAny }
							}
							const now = yield* heldBy(observer, pid, what)
							const next = yield* session(member, database)
							yield* completes(next, holding, what)
							yield* completes(holder, ["COMMIT"], what)
							return yield* phases(next, [...seen, ...now], true)
						})
					const { held, waited } = yield* phases(first, [], false)
					const named = yield* namedOids(observer, probe, before, what)
					const done = yield* Fiber.join(fiber)
					const after = yield* relations(c, what)
					return [
						...(waited ? [] : ["the statement never waits on the holder"]),
						...(done.kind === "failed" ? [`the statement fails ${done.sqlstate}`] : []),
						...lockFaults(probe, before, named, held),
						...rewriteFaults(probe, before, after)
					]
				}
			}
		})
	)

/** The counterexample run of a probe on `database`: its faults. */
const costRun = (
	member: PgMember,
	database: string,
	probe: Probe,
	rows: ReadonlyArray<string>,
	sqlstate: string,
	what: string
): Effect.Effect<ReadonlyArray<string>> =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* session(member, database)
			yield* completes(
				c,
				[...probe.fixture, ...rows, ...probe.setup],
				`${what}: counterexample setup`
			)
			const done = yield* ran(c, probe.statement)
			const got = done.kind === "failed" ? done.sqlstate : "00000"
			return got === sqlstate ? [] : [`over the counterexample it ends ${got}, its row ${sqlstate}`]
		})
	)

/** A database of its own for `run`, made from template0 beside `database` and dropped after, then `teardown`. */
const onDatabase = <A>(
	member: PgMember,
	database: string,
	own: string,
	teardown: ReadonlyArray<string>,
	run: Effect.Effect<A>
): Effect.Effect<A> => {
	const admin = (sqls: ReadonlyArray<string>, what: string) =>
		Effect.scoped(session(member, database).pipe(Effect.flatMap((c) => completes(c, sqls, what))))
	return admin(
		[...teardown, `CREATE DATABASE "${own}" TEMPLATE template0`],
		`a database ${own}`
	).pipe(
		Effect.andThen(run),
		Effect.ensuring(admin([`DROP DATABASE "${own}" WITH (FORCE)`, ...teardown], `drop ${own}`))
	)
}

/** Every fault of one probe, each naming its op and statement. */
const probed = (
	member: PgMember,
	database: string,
	probe: Probe
): Effect.Effect<ReadonlyArray<string>> => {
	const what = `op ${String(probe.op)} (${probe.statement})`
	const own = `${database}_o${String(probe.op)}`
	const locks = onDatabase(member, database, own, probe.teardown, lockRun(member, own, probe, what))
	const cost =
		probe.cost.kind === "counterexample"
			? onDatabase(
					member,
					database,
					`${own}_c`,
					probe.teardown,
					costRun(member, `${own}_c`, probe, probe.cost.rows, probe.cost.sqlstate, what)
				)
			: Effect.succeed([])
	return Effect.map(Effect.all([locks, cost]), ([l, c]) =>
		Arr.map([...l, ...c], (fault) => `${what}: ${fault}`)
	)
}

/** Every statement kind's probe holds its row on a fresh database of stock PostgreSQL 19. */
export const everyLockRowHolds = property.exhaust(
	finite((source) =>
		source.draw(element(["every statement kind of Grizzle.Migrate.Kinds.allDdlOpKinds"]))
	),
	{
		needs: { db: Database.fresh(empty) },
		situations: [],
		check:
			({ db }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const all = yield* probes
						assert.ok(all.length > 0, `${golden} holds no probe`)
						const faults = yield* Effect.forEach(all, (probe) =>
							probed(clone.member, clone.name, probe)
						)
						assert.deepEqual(Arr.flatten(faults), [], "every probe holds its row")
					})
				),
		oracle: {
			kind: "specification",
			name: "each statement kind's row, Grizzle.Migrate.Axioms.axiomOf"
		},
		box: "every statement kind's probe, each on a fresh database of its own, its counterexample on another",
		kept: [],
		kills: [
			{
				file: "compiler/ddl/test/golden/migrate.probes.json",
				original:
					'{"cost":{"kind":"relfilenode"},"expected":{"locks":[{"locktype":"relation","mode":"ShareLock","relation":"probe_t"}]',
				replacement:
					'{"cost":{"kind":"relfilenode"},"expected":{"locks":[{"locktype":"relation","mode":"ShareUpdateExclusiveLock","relation":"probe_t"}]',
				why: "CREATE INDEX's row declares SHARE UPDATE EXCLUSIVE, the lock CREATE INDEX CONCURRENTLY takes, where PostgreSQL takes SHARE, which blocks every write."
			}
		]
	}
)
