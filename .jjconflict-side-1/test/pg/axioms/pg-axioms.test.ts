/**
 * Every PostgreSQL assumption the compiler relies on (compiler/core Grizzle.PgAxiom, each axiom's `axiomTest`), probed
 * against stock PostgreSQL 19: the probes as the gate's build of compiler/core/test/grizzle-core-axioms prints them
 * (compiler/test/tests.list: built), each axiom on a fresh database, each probe of an axiom that states several on a
 * database of its own. A limit holds at its edge and fails past it with its SQLSTATE, a result returns its text, an
 * error fails with its SQLSTATE, and two sessions' statements each do what they state, blocking where they state they
 * block. A PostgreSQL that moves an edge or a behaviour fails here, naming the axiom.
 *
 * Oracle: each axiom's own statement (its probe), as Grizzle.PgAxiom states it.
 *
 * Features: each axiom.
 */

import { isArray, isObject, type Json, readJson, safeInteger } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, Fiber, Option, Ref, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"

/** What one statement of a probe does once it runs. */
type Immediate =
	| { readonly kind: "completes" }
	| { readonly kind: "returns"; readonly text: string }
	| { readonly kind: "fails"; readonly sqlstate: string }

/** One statement of a two-session probe. */
interface Statement {
	readonly session: number
	readonly sql: string
	readonly blocks: boolean
	readonly outcome: Immediate
}

/** An axiom's probe (Grizzle.PgAxiom.AxiomProbe), as the probes' printer writes it. */
type Probe =
	| {
			readonly kind: "limit"
			readonly setup: ReadonlyArray<string>
			readonly atLimit: string
			readonly pastLimit: string
			readonly sqlstate: string
	  }
	| {
			readonly kind: "result"
			readonly setup: ReadonlyArray<string>
			readonly sql: string
			readonly expected: string
	  }
	| {
			readonly kind: "error"
			readonly setup: ReadonlyArray<string>
			readonly sql: string
			readonly sqlstate: string
	  }
	| {
			readonly kind: "sessions"
			readonly setup: ReadonlyArray<string>
			readonly statements: ReadonlyArray<Statement>
	  }
	| { readonly kind: "all"; readonly probes: ReadonlyArray<Probe> }
	| { readonly kind: "none" }

/** One axiom: its index in Grizzle.PgAxiom.allPgAxioms, its citation and its probe. */
interface Axiom {
	readonly index: number
	readonly citation: string
	readonly probe: Probe
}

/** The printer the Idris gate builds, run from the checkout under test. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const printer = new URL(
	"../../../compiler/test/build/tools/grizzle-core-axioms",
	import.meta.url
).pathname
=======
const printer = new URL("../../../compiler/test/build/tools/grizzle-core-axioms", import.meta.url)
	.pathname
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
const printer = new URL("../../../compiler/test/build/tools/grizzle-core-axioms", import.meta.url)
	.pathname
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
const printer = new URL("../../../compiler/test/build/tools/grizzle-core-axioms", import.meta.url)
	.pathname
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** A member of a printed object: its text, number, items or object, or a failed read naming what is missing. */
const memberOf = (value: Json, key: string): Json => {
	const found = isObject(value) ? value.members.get(key) : undefined
	assert.ok(found !== undefined, `the probes' printer wrote no ${key}`)
	return found
}

const textOf = (value: Json, key: string): string => {
	const found = memberOf(value, key)
	assert.ok(typeof found === "string", `the probes' printer wrote ${key} as no text`)
	return found
}

const itemsOf = (value: Json, key: string): ReadonlyArray<Json> => {
	const found = memberOf(value, key)
	assert.ok(isArray(found), `the probes' printer wrote ${key} as no list`)
	return found.items
}

const textsOf = (value: Json, key: string): ReadonlyArray<string> =>
	Arr.map(itemsOf(value, key), (item) => {
		assert.ok(typeof item === "string", `the probes' printer wrote an item of ${key} as no text`)
		return item
	})

const immediateOf = (value: Json): Immediate => {
	switch (textOf(value, "kind")) {
		case "completes":
			return { kind: "completes" }
		case "returns":
			return { kind: "returns", text: textOf(value, "text") }
		default:
			return { kind: "fails", sqlstate: textOf(value, "sqlstate") }
	}
}

const statementOf = (value: Json): Statement => {
	const outcome = memberOf(value, "outcome")
	return {
		session: safeInteger(memberOf(value, "session")) ?? -1,
		sql: textOf(value, "sql"),
		blocks: memberOf(outcome, "blocks") === true,
		outcome: immediateOf(memberOf(outcome, "then"))
	}
}

const probeOf = (value: Json): Probe => {
	const kind = textOf(value, "kind")
	switch (kind) {
		case "limit":
			return {
				kind,
				setup: textsOf(value, "setup"),
				atLimit: textOf(value, "atLimit"),
				pastLimit: textOf(value, "pastLimit"),
				sqlstate: textOf(value, "sqlstate")
			}
		case "result":
			return {
				kind,
				setup: textsOf(value, "setup"),
				sql: textOf(value, "sql"),
				expected: textOf(value, "expected")
			}
		case "error":
			return {
				kind,
				setup: textsOf(value, "setup"),
				sql: textOf(value, "sql"),
				sqlstate: textOf(value, "sqlstate")
			}
		case "sessions":
			return {
				kind,
				setup: textsOf(value, "setup"),
				statements: Arr.map(itemsOf(value, "statements"), statementOf)
			}
		case "all":
			return { kind, probes: Arr.map(itemsOf(value, "probes"), probeOf) }
		default:
			return { kind: "none" }
	}
}

/** Every axiom, as the printer of the checkout under test prints them. */
const printedAxioms: Effect.Effect<
	ReadonlyArray<Axiom>,
	never,
	ChildProcessSpawner.ChildProcessSpawner
> = Effect.scoped(
	Effect.gen(function* () {
		const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
		const handle = yield* Effect.orDie(spawner.spawn(ChildProcess.make(printer, [], { env: {} })))
		const [stdout, status] = yield* Effect.orDie(
			Effect.all([handle.stdout.pipe(Stream.decodeText, Stream.mkString), handle.exitCode], {
				concurrency: "unbounded"
			})
		)
		assert.equal(Number(status), 0, `${printer} ended with status ${String(status)}`)
		const read = readJson(stdout)
		assert.ok(read.tag === "Read", `${printer} printed no JSON`)
		const value = read.value
		assert.ok(isArray(value), `${printer} printed no list`)
		return Arr.map(value.items, (axiom) => ({
			index: safeInteger(memberOf(axiom, "index")) ?? -1,
			citation: textOf(axiom, "citation"),
			probe: probeOf(memberOf(axiom, "probe"))
		}))
	})
)

/**
 * The CPU a worker may spend opening the empty template every probe's database clones.
 *
 * @limitKind provisional
 * @owner the PostgreSQL axioms' test (test/pg/axioms)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

/** An empty database: what each probe starts from. */
const empty = Template.database({
	declaredIn: import.meta,
	name: "pg-axioms",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** The member's bootstrap superuser over its socket, in `database`, every value read as its text. */
const superuser = (member: PgMember, database: string): Pg.ClientConfig => ({
	host: member.socket,
	port: member.port,
	user: bootstrapSuperuser(),
	database,
	types: { getTypeParser: () => (text: string) => text }
})

/** A session on `database`, ended with its scope. */
const session = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client(superuser(member, database))
			return client.connect().then(() => client)
		}),
		(client) => Effect.promise(() => client.end())
	)

/** A server error's SQLSTATE, or what else the statement failed with. */
const codeOf = (error: unknown): string =>
	typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
		? error.code
		: `not a server error: ${String(error)}`

/** What a statement did: completed with its first row's first column (as text, where it returns one), or failed. */
type Done =
	| { readonly kind: "rows"; readonly first: Option.Option<string> }
	| { readonly kind: "failed"; readonly sqlstate: string }

const ran = (client: Pg.Client, sql: string): Effect.Effect<Done> =>
	Effect.promise(() =>
		client.query({ text: sql, rowMode: "array" }).then(
			(result): Done => {
				const row: ReadonlyArray<unknown> | undefined = result.rows[0]
				const cell = row?.[0]
				return { kind: "rows", first: typeof cell === "string" ? Option.some(cell) : Option.none() }
			},
			(error: unknown): Done => ({ kind: "failed", sqlstate: codeOf(error) })
		)
	)

const doneText = (done: Done): string =>
	done.kind === "failed"
		? `fails ${done.sqlstate}`
		: Option.match(done.first, { onNone: () => "completes", onSome: (text) => `returns ${text}` })

/** That a statement did what its outcome states. */
const holds = (done: Done, then: Immediate, what: string): void => {
	switch (then.kind) {
		case "completes":
			assert.equal(done.kind === "rows" ? "completes" : doneText(done), "completes", what)
			return
		case "returns":
			assert.equal(doneText(done), `returns ${then.text}`, what)
			return
		case "fails":
			assert.equal(doneText(done), `fails ${then.sqlstate}`, what)
			return
	}
}

/** Every setup statement, in order, each completing. */
const setUp = (
	client: Pg.Client,
	setup: ReadonlyArray<string>,
	what: string
): Effect.Effect<void> =>
	Effect.forEach(
		setup,
		(sql) =>
			ran(client, sql).pipe(
				Effect.map((done) => holds(done, { kind: "completes" }, `${what}: setup ${sql}`))
			),
		{ discard: true }
	)

/** Every SQL text a probe holds. */
const textsIn = (probe: Probe): ReadonlyArray<string> => {
	switch (probe.kind) {
		case "limit":
			return [...probe.setup, probe.atLimit, probe.pastLimit]
		case "result":
		case "error":
			return [...probe.setup, probe.sql]
		case "sessions":
			return [...probe.setup, ...Arr.map(probe.statements, (s) => s.sql)]
		case "all":
			return Arr.flatMap(probe.probes, textsIn)
		case "none":
			return []
	}
}

/**
 * The roles a probe's statements create: a role is the cluster's, not its database's, so the runner drops each before
 * the probe (one a stopped run left) and after it (its objects in the probe's database first).
 */
const rolesOf = (probe: Probe): ReadonlyArray<string> =>
	Arr.dedupe(
		Arr.flatMap(textsIn(probe), (sql) =>
			Arr.flatMap(Arr.drop(Str.split(sql, "CREATE ROLE "), 1), (rest): ReadonlyArray<string> => {
				const role = roleName(rest)
				return role === "" ? [] : [role]
			})
		)
	)

/** The role name a text starts with: its leading lowercase letters, digits and underscores. */
const roleName = (text: string): string =>
	Arr.join(
		Arr.takeWhile(Str.split(text, ""), (c) =>
			Str.includes(c)("abcdefghijklmnopqrstuvwxyz0123456789_")
		),
		""
	)

/** Drops each role that stands, its objects in `database` first when `owned`. */
const dropRoles = (
	member: PgMember,
	database: string,
	roles: ReadonlyArray<string>,
	owned: boolean
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const admin = yield* session(member, database)
			for (const role of roles) {
				const stands = yield* ran(admin, `SELECT 1 FROM pg_roles WHERE rolname = '${role}'`)
				if (stands.kind !== "rows" || Option.isNone(stands.first)) {
					continue
				}
				if (owned) {
					const dropped = yield* ran(admin, `DROP OWNED BY "${role}"`)
					holds(dropped, { kind: "completes" }, `drop what ${role} owns`)
				}
				const gone = yield* ran(admin, `DROP ROLE "${role}"`)
				holds(gone, { kind: "completes" }, `drop ${role}`)
			}
		})
	)

/** Whether the backend `pid` waits on a lock. */
const waiting = (observer: Pg.Client, pid: string): Effect.Effect<boolean> =>
	Effect.map(
		ran(
			observer,
			`SELECT (wait_event_type = 'Lock')::text FROM pg_stat_activity WHERE pid = ${pid}`
		),
		(done) => done.kind === "rows" && Option.getOrElse(done.first, () => "") === "true"
	)

/** Waits until the backend `pid` waits on a lock, or its statement ends (`ended`), which fails the probe. */
const blocked = (
	observer: Pg.Client,
	pid: string,
	ended: Ref.Ref<boolean>,
	what: string
): Effect.Effect<void> =>
	awaitFact(
		Effect.gen(function* () {
			const waits = yield* waiting(observer, pid)
			const over = yield* Ref.get(ended)
			return waits ? Option.some("waits") : over ? Option.some("ended") : Option.none()
		})
	).pipe(Effect.map((seen) => assert.equal(seen, "waits", `${what} blocks`)))

/** The backend of a session. */
const pidOf = (client: Pg.Client): Effect.Effect<string> =>
	Effect.map(ran(client, "SELECT pg_backend_pid()::text"), (done) =>
		done.kind === "rows" ? Option.getOrElse(done.first, () => "") : ""
	)

/** A database of its own for `run`, made from template0 beside `database` and dropped after. */
const onDatabase = (
	member: PgMember,
	database: string,
	own: string,
	run: Effect.Effect<void>
): Effect.Effect<void> =>
	Effect.scoped(
		session(member, database).pipe(
			Effect.flatMap((admin) => ran(admin, `CREATE DATABASE "${own}" TEMPLATE template0`)),
			Effect.map((done) => holds(done, { kind: "completes" }, `a database ${own}`))
		)
	).pipe(
		Effect.andThen(run),
		Effect.ensuring(
			Effect.scoped(
				session(member, database).pipe(
					Effect.flatMap((admin) => ran(admin, `DROP DATABASE "${own}" WITH (FORCE)`))
				)
			)
		)
	)

/** A probe on `database`, between its roles' drops. */
const probed = (
	member: PgMember,
	database: string,
	probe: Probe,
	what: string
): Effect.Effect<void> => {
	if (probe.kind === "all") {
		return probedOnce(member, database, probe, what)
	}
	const roles = rolesOf(probe)
	return dropRoles(member, database, roles, false).pipe(
		Effect.andThen(probedOnce(member, database, probe, what)),
		Effect.ensuring(dropRoles(member, database, roles, true))
	)
}

const probedOnce = (
	member: PgMember,
	database: string,
	probe: Probe,
	what: string
): Effect.Effect<void> =>
	Effect.scoped(
		Effect.gen(function* () {
			switch (probe.kind) {
				case "none":
					return
				case "all": {
					for (const [k, each] of probe.probes.entries()) {
						const own = `${database}_${String(k)}`
						yield* onDatabase(
							member,
							database,
							own,
							probed(member, own, each, `${what} probe ${String(k)}`)
						)
					}
					return
				}
				case "limit": {
					const client = yield* session(member, database)
					yield* setUp(client, probe.setup, what)
					const at = yield* ran(client, probe.atLimit)
					holds(at, { kind: "completes" }, `${what}: at its limit, ${probe.atLimit}`)
					const past = yield* ran(client, probe.pastLimit)
					holds(
						past,
						{ kind: "fails", sqlstate: probe.sqlstate },
						`${what}: past its limit, ${probe.pastLimit}`
					)
					return
				}
				case "result": {
					const client = yield* session(member, database)
					yield* setUp(client, probe.setup, what)
					const done = yield* ran(client, probe.sql)
					holds(done, { kind: "returns", text: probe.expected }, `${what}: ${probe.sql}`)
					return
				}
				case "error": {
					const client = yield* session(member, database)
					yield* setUp(client, probe.setup, what)
					const done = yield* ran(client, probe.sql)
					holds(done, { kind: "fails", sqlstate: probe.sqlstate }, `${what}: ${probe.sql}`)
					return
				}
				case "sessions": {
					const first = yield* session(member, database)
					const second = yield* session(member, database)
					const observer = yield* session(member, database)
					const clients = [first, second] as const
					yield* setUp(first, probe.setup, what)
					const firstPid = yield* pidOf(first)
					const secondPid = yield* pidOf(second)
					const pids = [firstPid, secondPid] as const
					const pending: Array<
						Option.Option<{
							readonly fiber: Fiber.Fiber<Done>
							readonly outcome: Immediate
							readonly what: string
						}>
					> = [Option.none(), Option.none()]
					for (const [i, statement] of probe.statements.entries()) {
						const at = `${what}: statement ${String(i)} (session ${String(statement.session)}) ${statement.sql}`
						const s = statement.session === 1 ? 1 : 0
						const earlier = pending[s] ?? Option.none()
						if (Option.isSome(earlier)) {
							const unblocked = yield* Fiber.join(earlier.value.fiber)
							holds(unblocked, earlier.value.outcome, earlier.value.what)
							pending[s] = Option.none()
						}
						const ended = yield* Ref.make(false)
						const fiber = yield* Effect.forkScoped(
							ran(clients[s], statement.sql).pipe(Effect.tap(() => Ref.set(ended, true)))
						)
						if (statement.blocks) {
							yield* blocked(observer, pids[s], ended, at)
							pending[s] = Option.some({ fiber, outcome: statement.outcome, what: at })
						} else {
							const done = yield* Fiber.join(fiber)
							holds(done, statement.outcome, at)
						}
					}
					for (const left of pending) {
						if (Option.isNone(left)) {
							continue
						}
						const done = yield* Fiber.join(left.value.fiber)
						holds(done, left.value.outcome, left.value.what)
					}
					return
				}
			}
		})
	)

/** Every axiom's probe holds on a fresh database of stock PostgreSQL 19, each axiom on its own. */
export const everyPostgresAxiomHolds = property.exhaust(
	finite((source) => source.draw(element(["every axiom Grizzle.PgAxiom.allPgAxioms holds"]))),
	{
		needs: { db: Database.fresh(empty) },
		situations: [],
		check:
			({ db }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const axioms = yield* printedAxioms
						assert.ok(axioms.length > 0, "the probes' printer printed no axiom")
						for (const axiom of axioms) {
							const own = `${clone.name}_a${String(axiom.index)}`
							yield* onDatabase(
								clone.member,
								clone.name,
								own,
								probed(
									clone.member,
									own,
									axiom.probe,
									`axiom ${String(axiom.index)} (${axiom.citation})`
								)
							)
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "each axiom's own statement, Grizzle.PgAxiom.axiomTest"
		},
		box: "every axiom of Grizzle.PgAxiom.allPgAxioms, each on a fresh database, each probe of an axiom that states several on its own",
		kept: [],
		kills: []
	}
)
