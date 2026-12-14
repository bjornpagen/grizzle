/**
 * Live reads of metis's den watch shapes against PostgreSQL 19 (packages/run's LiveLeader and watch over
 * live-shapes.schema.g.js): holds (one relation), pending (Step ▷ Result), running (Finish ▷ Result, projected to its scope),
 * requested (Root ⋈ Scope ▷ Admitted ▷ Skipped), exclusives (Exclusive ▷ Released) and pausedAll (Paused ▷ Resumed),
 * the shapes of the 19 generated watches of metis 3e6661a83d (speech-flow, media-grant-flow, media-copy,
 * analytics-refresh). A case installs the web fixture and the shapes fresh, then draws one shape and a sequence of
 * transactions over its relations, each committed or rolled back:
 *
 * - a commit at the subscription handoff: the first transaction commits while the watch subscribes and reads its
 *   snapshot;
 * - every later transaction in turn; after each, the rows the watch holds come to equal a clean read of its query;
 * - rollback silence: no event ever names a key that no clean read held (an aborted write is never streamed);
 * - recovery: the leader ends (its layer's scope closes), the watch fails Unavailable `live`, and a new leader and
 *   watch come to hold a clean read, then follow one more commit.
 *
 * Oracle: a clean read of the shape's query (its snapshot statement, run directly) after each transaction.
 *
 * Features: each of the seven shapes (a timestamptz-keyed one among them), a rolled back transaction, a leader's end;
 * every write kind (insert, delete, an update moving a key or setting another column, a TRUNCATE); and a watch of a
 * relation the publication does not hold, refused typed.
 */
import {
	type LiveEvent,
	LiveLeader,
	NodeDb,
	principal,
	type ReadError,
	type Watch,
	watch
} from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { type Reached } from "@bjornpagen/testing/features"
import { array, boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { waitingOn } from "@bjornpagen/testing/live"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	Cause,
	Duration,
	Effect,
	Exit,
	Fiber,
	FileSystem,
	Layer,
	Option,
	Queue,
	Record as Rec,
	Redacted,
	Scope,
	Stream,
	String as Str
} from "effect"
import * as Pg from "pg"
import {
	exclusives,
	holds,
	pausedAll,
	pending,
	requested,
	running,
	type ShapeRow,
	attempts,
	unpublished
} from "#run-fixtures/live-shapes.schema.g.js"
import { author, web } from "#run-fixtures/web.schema.g.js"

/**
 * The CPU a worker may spend opening the installation's template: two installs of a few dozen statements.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of web.install.sql and live-shapes.install.sql on one member
 * @guards a build that hangs or grows holds a worker without bound
 */
const templateBudgetMillis = 30_000

const fixture = (name: string) =>
	new URL(`../../../packages/run/test/fixtures/${name}`, import.meta.url).pathname

const superuserClient = (member: PgMember, database: string): Promise<Pg.Client> => {
	const client = new Pg.Client({
		host: member.socket,
		port: member.port,
		user: bootstrapSuperuser(),
		database
	})
	return client.connect().then(() => client)
}

const installed = Template.database({
	declaredIn: import.meta,
	name: "live shapes",
	content: "packages/run/test/fixtures/live-shapes.install.sql",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const web = yield* Effect.orDie(fs.readFileString(fixture("web.install.sql")))
			const shapes = yield* Effect.orDie(fs.readFileString(fixture("live-shapes.install.sql")))
			yield* Effect.acquireUseRelease(
				Effect.promise(() => superuserClient(target.member, target.name)),
				(client) => Effect.promise(() => client.query(web).then(() => client.query(shapes))),
				(client) => Effect.promise(() => client.end())
			)
		})
})

/** A live shape's input: none. */
type NoInput = Readonly<Record<string, never>>

const noInput: NoInput = {}

type ShapeName =
	| "holds"
	| "pending"
	| "running"
	| "requested"
	| "exclusives"
	| "pausedAll"
	| "attempts"

type Feature = ShapeName | "a rolled back transaction" | "a leader's end"

/** A relation of a shape: its name, its key's columns and its other columns, each with the few texts it takes. */
interface Relation {
	readonly name: string
	readonly key: Readonly<Record<string, ReadonlyArray<string>>>
	readonly other: Readonly<Record<string, ReadonlyArray<string>>>
}

/**
 * One write of a transaction: a row inserted (if absent) or deleted by its key, an update moving its key or keeping it
 * (setting another column), or the relation truncated.
 */
type Write =
	| {
			readonly op: "insert"
			readonly relation: string
			readonly row: Readonly<Record<string, string>>
	  }
	| {
			readonly op: "delete"
			readonly relation: string
			readonly key: Readonly<Record<string, string>>
	  }
	| {
			readonly op: "update"
			readonly relation: string
			readonly key: Readonly<Record<string, string>>
			readonly column: string
			readonly value: string
	  }
	| { readonly op: "truncate"; readonly relation: string }

const pick =
	(values: ReadonlyArray<string>): Gen<string> =>
	(s) =>
		s.draw(element(Arr.isReadonlyArrayNonEmpty(values) ? values : (["?"] as const)))

/** The values of `columns` drawn. */
const drawRow =
	(
		columns: Readonly<Record<string, ReadonlyArray<string>>>
	): Gen<Readonly<Record<string, string>>> =>
	(s) =>
		Rec.map(columns, (values) => s.draw(pick(values)))

/** A write to one of `relations`, every kind drawn: an update moves a key column or sets another one. */
const writeOf =
	(relations: Arr.NonEmptyReadonlyArray<Relation>): Gen<Write> =>
	(s) => {
		const relation = s.draw(element(relations))
		const op = s.draw(element(["insert", "delete", "update", "truncate"] as const))
		const key = s.draw(drawRow(relation.key))
		switch (op) {
			case "insert":
				return { op, relation: relation.name, row: { ...key, ...s.draw(drawRow(relation.other)) } }
			case "delete":
				return { op, relation: relation.name, key }
			case "update": {
				const columns = Rec.toEntries({ ...relation.key, ...relation.other })
				if (!Arr.isReadonlyArrayNonEmpty(columns)) {
					return { op: "delete", relation: relation.name, key }
				}
				const [column, values] = s.draw(element(columns))
				return { op, relation: relation.name, key, column, value: s.draw(pick(values)) }
			}
			case "truncate":
				return { op, relation: relation.name }
		}
	}

const two = (a: string, b: string): ReadonlyArray<string> => [a, b]

/** Each shape's watch and its relations. */
const shapes: Readonly<
	Record<
		ShapeName,
		{
			readonly watch: Watch<NoInput, ShapeRow, "author">
			readonly relations: Arr.NonEmptyReadonlyArray<Relation>
		}
	>
> = {
	holds: {
		watch: holds,
		relations: [
			{ name: "Live", key: { resource: two("r1", "r2"), seat: two("s1", "s2") }, other: {} }
		]
	},
	pending: {
		watch: pending,
		relations: [
			{
				name: "Step",
				key: { root: two("a", "b"), step: two("1", "2") },
				other: { kind: two("k", "j") }
			},
			{ name: "Result", key: { root: two("a", "b"), step: two("1", "2") }, other: {} }
		]
	},
	running: {
		watch: running,
		relations: [
			{
				name: "Finish",
				key: { root: two("a", "b"), step: two("1", "2") },
				other: { scope: two("x", "y") }
			},
			{ name: "Result", key: { root: two("a", "b"), step: two("1", "2") }, other: {} }
		]
	},
	requested: {
		watch: requested,
		relations: [
			{ name: "Root", key: { root: two("x", "y") }, other: {} },
			{ name: "Scope", key: { root: two("x", "y"), scope: two("x", "z") }, other: {} },
			{ name: "Admitted", key: { root: two("x", "y"), scope: two("x", "z") }, other: {} },
			{ name: "Skipped", key: { root: two("x", "y"), scope: two("x", "z") }, other: {} }
		]
	},
	exclusives: {
		watch: exclusives,
		relations: [
			{
				name: "Exclusive",
				key: { kind: ["k"], key: two("p", "q"), turn: two("1", "2") },
				other: { scope: two("x", "y") }
			},
			{ name: "Released", key: { kind: ["k"], key: two("p", "q"), turn: two("1", "2") }, other: {} }
		]
	},
	pausedAll: {
		watch: pausedAll,
		relations: [
			{ name: "Paused", key: { target: two("t1", "t2"), turn: two("1", "2") }, other: {} },
			{ name: "Resumed", key: { target: two("t1", "t2"), turn: two("1", "2") }, other: {} }
		]
	},
	attempts: {
		watch: attempts,
		relations: [
			{
				name: "Attempt",
				key: { item: two("i1", "i2"), at: two("2026-12-13 10:00:00+00", "2026-12-13 04:00:00-06") },
				other: { note: two("n", "m") }
			}
		]
	}
}

interface Transaction {
	readonly writes: ReadonlyArray<Write>
	readonly committed: boolean
}

interface Drawn {
	readonly shape: ShapeName
	readonly transactions: ReadonlyArray<Transaction>
	/** The transaction a recovered watch follows after the leader's end, committed. */
	readonly after: Transaction
}

const drawnGen: Gen<Drawn> = (s) => {
	const shape = s.draw(
		element(["holds", "pending", "running", "requested", "exclusives", "pausedAll"] as const)
	)
	const transaction: Gen<Transaction> = (t) => ({
		writes: t.draw(array(writeOf(shapes[shape].relations), { min: 1, max: 3 })),
		committed: t.draw(boolean)
	})
	const first = s.draw(transaction)
	const rest = s.draw(array(transaction, { min: 1, max: 5 }))
	const after = s.draw(transaction)
	return {
		shape,
		transactions: [{ ...first, committed: true }, ...rest],
		after: { ...after, committed: true }
	}
}

const quote = (text: string): string => `'${Str.replaceAll("'", "''")(text)}'`

/** A write's statement (Write). */
const sqlOf = (w: Write): string => {
	const where = (key: Readonly<Record<string, string>>): string =>
		Arr.join(
			Arr.map(Rec.toEntries(key), ([c, v]) => `${c} = ${quote(v)}`),
			" AND "
		)
	switch (w.op) {
		case "insert": {
			const columns = Rec.keys(w.row)
			return `INSERT INTO den."${w.relation}" (${Arr.join(columns, ", ")}) VALUES (${Arr.join(
				Arr.map(columns, (c) => quote(w.row[c] ?? "")),
				", "
			)}) ON CONFLICT DO NOTHING`
		}
		case "delete":
			return `DELETE FROM den."${w.relation}" WHERE ${where(w.key)}`
		case "update":
			return `UPDATE den."${w.relation}" SET ${w.column} = ${quote(w.value)} WHERE ${where(w.key)} AND NOT EXISTS (SELECT FROM den."${w.relation}" AS o WHERE ${where({ ...w.key, [w.column]: w.value })})`
		case "truncate":
			return `TRUNCATE den."${w.relation}"`
	}
}

/** A row's text, its columns' texts in order, to compare rows by. */
const rowText = (row: ShapeRow): string =>
	Arr.join(
		Arr.map(Rec.toEntries(row), ([k, v]) => `${k}=${v}`),
		","
	)

/** A live read's rows of a clean read, keyed as the watch keys them. */
const cleanRead = (client: Pg.Client, w: Watch<NoInput, ShapeRow, "author">) =>
	Effect.map(
		Effect.promise(() =>
			client.query<Array<string>>({ text: w.snapshot.statement.text, rowMode: "array" })
		),
		(r) =>
			new Map(
				Arr.map(r.rows, (cells) => {
					const row = w.decode(cells)
					return [w.keyOf(row), rowText(row)] as const
				})
			)
	)

/** Every drawn sequence of transactions over a shape: the watch follows each commit and nothing else. */
export const aLiveReadOfEachDenShapeFollowsEveryCommitAndNothingElse = property.explore(drawnGen, {
	needs: { db: Database.fresh(installed) },
	situations: [
		"holds",
		"pending",
		"running",
		"requested",
		"exclusives",
		"pausedAll",
		"attempts",
		"a rolled back transaction",
		"a leader's end"
	] satisfies ReadonlyArray<Reached<Feature>>,
	check:
		({ db }, c: Case<Feature>) =>
		(drawn) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(drawn.shape)
					const shape = shapes[drawn.shape]
					const clone = yield* db
					const member = clone.member
					const tls =
						member.tls.kind === "tls"
							? { host: "localhost", ssl: { ca: member.tls.ca, servername: "localhost" } }
							: { host: member.socket }
					const as = (user: string, password: string): Pg.ClientConfig => ({
						user,
						password,
						database: clone.name,
						port: member.port,
						...tls
					})
					const admin = yield* Effect.acquireRelease(
						Effect.promise(() => superuserClient(member, clone.name)),
						(client) => Effect.promise(() => client.end())
					)
					yield* Effect.addFinalizer(() =>
						awaitFact(
							Effect.promise(() =>
								admin.query<Array<string>>({
									text: "SELECT count(*)::text FROM pg_replication_slots WHERE slot_name = 'grizzle_qti' AND (active OR pg_drop_replication_slot(slot_name) IS NULL)",
									rowMode: "array"
								})
							).pipe(
								Effect.map((r) => (r.rows[0]?.[0] === "0" ? Option.some(undefined) : Option.none()))
							)
						)
					)
					yield* Effect.promise(() =>
						admin.query(
							`GRANT USAGE ON SCHEMA qti, den TO ${member.owner}; GRANT SELECT ON ALL TABLES IN SCHEMA qti, den TO ${member.owner}`
						)
					)
					const who = principal(author, { sub: "user_1" })
					const everHeld = new Set<string>()
					const run = (t: Transaction) =>
						Effect.promise(() =>
							admin.query(
								`BEGIN; ${Arr.join(Arr.map(t.writes, sqlOf), "; ")}; ${t.committed ? "COMMIT" : "ROLLBACK"}`
							)
						)
					/** A leader and a watch in `scope`, its events in a queue, and the rows it holds. */
					const follow = (scope: Scope.Scope) =>
						Effect.gen(function* () {
							const services = yield* NodeDb.layer({
								login: web,
								connection: as("l_qti_web", "web"),
								deploymentId: "d_test"
							}).pipe(
								Layer.merge(
									LiveLeader.layer({
										login: web,
										connection: as(member.owner, Redacted.value(member.password))
									})
								),
								Layer.buildWithScope(scope),
								waitingOn(
									"the transactions running on the member, which the leader's slot arming waits out"
								)
							)
							const events = yield* Queue.unbounded<LiveEvent<ShapeRow>, ReadError | Cause.Done>()
							const fiber = yield* watch(shape.watch, noInput, who, Duration.seconds(10)).pipe(
								Stream.runIntoQueue(events),
								Effect.provideContext(services),
								Effect.forkScoped
							)
							return { events, fiber, services }
						})
					const state = { held: new Map<string, string>(), readies: 0 }
					const apply = (event: LiveEvent<ShapeRow>) => {
						if (event.tag === "Ready") {
							state.readies += 1
						} else if (event.tag === "Upsert") {
							assert.ok(
								everHeld.has(event.key),
								`an upsert names ${event.key}, a key a clean read held`
							)
							state.held.set(event.key, rowText(event.row))
						} else {
							state.held.delete(event.key)
						}
					}
					const settled = (events: Queue.Queue<LiveEvent<ShapeRow>, ReadError | Cause.Done>) =>
						Effect.gen(function* () {
							const clean = yield* cleanRead(admin, shape.watch)
							for (const key of clean.keys()) {
								everHeld.add(key)
							}
							const same = () =>
								state.readies > 0 &&
								state.held.size === clean.size &&
								Arr.every([...clean], ([k, v]) => state.held.get(k) === v)
							while (!same()) {
								const event = yield* Effect.orDie(Queue.take(events))
								apply(event)
							}
						})
					const firstScope = yield* Scope.make()
					const [first, ...rest] = drawn.transactions
					const handoff = yield* Effect.forkScoped(run(first ?? { writes: [], committed: true }))
					const one = yield* follow(firstScope)
					const refused = yield* watch(unpublished, noInput, who, Duration.seconds(10)).pipe(
						Stream.runDrain,
						Effect.provideContext(one.services),
						Effect.flip
					)
					assert.ok(
						refused._tag === "Unavailable" && refused.phase === "live",
						"a watch of a relation the publication does not hold is refused, typed"
					)
					yield* Fiber.join(handoff)
					yield* settled(one.events)
					for (const t of rest) {
						yield* run(t)
						if (!t.committed) {
							c.note("a rolled back transaction")
						}
						yield* settled(one.events)
					}
					yield* Scope.close(firstScope, Exit.void)
					c.note("a leader's end")
					const drained = yield* Queue.take(one.events).pipe(
						Effect.map(apply),
						Effect.forever,
						Effect.flip
					)
					assert.ok(
						!Cause.isDone(drained),
						"the watch ends with its leader as a failure, never a quiet end, never a wait"
					)
					state.held = new Map()
					state.readies = 0
					const secondScope = yield* Scope.make()
					yield* Effect.addFinalizer(() => Scope.close(secondScope, Exit.void))
					const two = yield* follow(secondScope)
					yield* settled(two.events)
					yield* run(drawn.after)
					yield* settled(two.events)
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "a clean read of the shape's query after each transaction"
	},
	kept: [],
	kills: []
})
