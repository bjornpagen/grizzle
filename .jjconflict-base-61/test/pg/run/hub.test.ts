/**
 * The watch hub loop end to end on stock PostgreSQL 19 (packages/run/src/hub.ts): den's `signals` pattern, whole
 * watches merged into one stream of change signals, over the generated `web` fixture's titles read as its author,
 * woken by the hub's rounds while a concurrent writer loads items; a resume across a gap; and a round from below the
 * floor, where a collection deleted the change row of a transaction the hub's last snapshot saw in progress.
 *
 * CONTROL, until the other lanes' generated pieces land (N-MIGRATE's minted watch_poll and watch_gc and hub login,
 * N-CONSTR2's change-table DDL, N-PLANAUTH's appends spliced into writes): the hub's functions are Grizzle.Watch.Hub's
 * printed bodies (print-hub, over the e2e watches: Tag by tag, Item whole, Tag whole), installed by hand as
 * test/pg/watch/hub does, and qti."Item"'s writes append to "ch__Web__Item" through a statement trigger standing in
 * for the compiled append (Watch.Append's insertWhole: one row of the writing transaction's xid per statement).
 *
 * Oracle: the read's own value after the writer (every watch's last event equals it, and each event's value holds the
 * one before it: the writer only inserts); a resume's Resynced value is the read's value after the gap; the row the
 * collection deleted is gone, and the watch still shows its item.
 *
 * Features: the watch hub (loop, rounds, collection, floor), the runtime watch.
 */

import {
	Deadline,
	type Hub,
	type HubHandle,
	type ReadError,
	type Stale,
	load,
	NodeDb,
	principal,
	read,
	type Route,
	serveHub,
	type WatchEvent,
	watched
} from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	Duration,
	Effect,
	Fiber,
	FileSystem,
	Layer,
	Option,
	Queue,
	Redacted,
	Stream
} from "effect"
import * as Pg from "pg"
import { author, loadItems, titles, web } from "#run-fixtures/web.schema.g.js"
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"
import { hubLogin, hubSetup, hubTeardown, printedHub } from "#test/pg/watch/hub.fixtures.ts"

const templateBudgetMillis = 30_000

const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

const installed = Template.database({
	declaredIn: import.meta,
	name: "web-hub",
	content: "packages/run/test/fixtures/web.install.sql",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const sql = yield* Effect.orDie(fs.readFileString(installFile))
			const client = new Pg.Client({
				host: target.member.socket,
				port: target.member.port,
				user: bootstrapSuperuser(),
				database: target.name
			})
			yield* Effect.acquireUseRelease(
				Effect.promise(() => client.connect()),
				() => Effect.promise(() => client.query(sql)),
				() => Effect.promise(() => client.end())
			)
		})
})

/** The control's append: qti."Item"'s every write statement appends its transaction to "ch__Web__Item". */
const itemAppends = (database: string): ReadonlyArray<string> => [
	`CREATE FUNCTION "__grizzle__Web".item_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$BEGIN INSERT INTO "__grizzle__Web"."ch__Web__Item" (__xact) VALUES (pg_current_xact_id()); RETURN NULL; END$$`,
	`ALTER FUNCTION "__grizzle__Web".item_changed() OWNER TO "${database}_internals"`,
	`CREATE TRIGGER item_changed AFTER INSERT OR UPDATE OR DELETE ON qti."Item" FOR EACH STATEMENT EXECUTE FUNCTION "__grizzle__Web".item_changed()`
]

/** The hub under the printed `callGate`; the printed poll's scans in order: Tag by tag, Item whole, Tag whole. */
const hubProgram = (callGate: Hub["callGate"]) =>
	({
		callGate,
		poll: {
			name: "hub_poll",
			text: `SELECT c__0, c__1, c__2, c__3 FROM "__grizzle__Web".watch_poll($1::pg_snapshot, $2::int8[], $3::text[], $4::int8[], $5::int8[])`,
			advice: "",
			params: ["pg_snapshot", "int8[]", "text[]", "int8[]", "int8[]"],
			columns: [
				{ name: "c__0", type: "pg_snapshot" },
				{ name: "c__1", type: "bool" },
				{ name: "c__2", type: "int8[]" },
				{ name: "c__3", type: "xid8[]" }
			]
		},
		gc: {
			name: "hub_gc",
			text: `SELECT FROM "__grizzle__Web".watch_gc($1::xid8)`,
			advice: "",
			params: ["xid8"],
			columns: []
		},
		scans: [{ bound: 1 }, { bound: 0 }, { bound: 0 }]
	}) as const satisfies Hub

/** titles(standard) reads Item whole: the printed poll's second scan. */
const itemWhole: ReadonlyArray<Route> = [{ scan: 1, values: [] }]

const who = principal(author, { sub: "user_1" })

/** The bound of every call and every wait of the scenario. */
const bound = Duration.seconds(30)

const within = Deadline.within(bound)

/** Fails the scenario, rather than hanging it, when what it waits for does not come within the bound. */
const awaited =
	(what: string) =>
	<A, E, R>(self: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
		Effect.timeoutOrElse(self, {
			duration: bound,
			orElse: () => Effect.die(new Error(`${what} did not come within ${Duration.format(bound)}`))
		})

/** The freshness the signals watches declare: the hub's period while they are registered. */
const freshness = Duration.millis(50)

/** A freshness no wait of a scenario reaches: its rounds are the ones it asks for. */
const asked = Duration.hours(1)

const loaded = (id: string, standard: string) =>
	load(loadItems, {}, [{ items: [{ id, title: `t_${id}`, standard }] }], who).pipe(
		within,
		Effect.orDie
	)

const valueOf = (standard: string) => read(titles, { standard }, who).pipe(within, Effect.orDie)

type Event = WatchEvent<ReadonlyArray<string>>

/** den's `signals`: a change for every event that carries a value, and the watch's error for an error. */
const signals = <E, R>(events: Stream.Stream<Event, E, R>) =>
	events.pipe(
		Stream.filter((e) => e.tag !== "Stale"),
		Stream.map((): Option.Option<E> => Option.none()),
		Stream.catch((e) => Stream.make(Option.some(e)))
	)

/** A watch of titles(standard) through `hub`, its events into a queue, running in the scope. */
const following = (
	hub: HubHandle,
	standard: string,
	position: Parameters<typeof watched>[4],
	declared: Duration.Duration
) =>
	Effect.gen(function* () {
		const events = yield* Queue.unbounded<Event>()
		const fiber = yield* watched(
			hub,
			titles,
			{ standard },
			who,
			position,
			itemWhole,
			declared
		).pipe(
			Stream.runForEach((e) => Queue.offer(events, e)),
			within,
			Effect.orDie,
			Effect.forkScoped
		)
		return { events, fiber }
	})

/** Takes events until one's value is `want`; their values, in order. */
const until = (events: Queue.Queue<Event>, want: ReadonlyArray<string>) =>
	Effect.gen(function* () {
		const seen: Array<ReadonlyArray<string>> = []
		for (;;) {
			const e = yield* Queue.take(events)
			if (e.tag === "Stale") {
				return assert.fail("a watch of the read's own plan is never Stale")
			}
			seen.push(e.value)
			if (Arr.makeEquivalence((a: string, b: string) => a === b)(e.value, want)) {
				return seen
			}
		}
	}).pipe(within, Effect.orDie, awaited("an event of the read's value"))

const superuser = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database
			})
			return client.connect().then(() => client)
		}),
		(client) => Effect.promise(() => client.end())
	)

const sql = (client: Pg.Client, text: string, values: ReadonlyArray<string>) =>
	Effect.promise(() =>
		client
			.query({ text, values: [...values], rowMode: "array" })
			.then((r) => Arr.map(r.rows, (row: ReadonlyArray<unknown>) => Arr.map(row, String)))
	)

/** The hub loop wakes den's signals watches through a concurrent writer, a resume across a gap and a floor passed. */
export const theHubLoopWakesEveryWatchThroughWritesGapsAndTheFloor = property.exhaust(
	finite((source) =>
		source.draw(
			element(["den's signals over titles(S.1) and titles(S.2), a writer, a gap, a floor"])
		)
	),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const member: PgMember = clone.member
						const owner = yield* superuser(member, clone.name)
						const { poll, gc, callGate } = yield* printedHub
						yield* Effect.acquireRelease(
							Effect.forEach(
								[...hubSetup(clone.name, poll, gc), ...itemAppends(clone.name)],
								(statement) => sql(owner, statement, []),
								{ discard: true }
							),
							() =>
								Effect.forEach(hubTeardown(clone.name), (statement) => sql(owner, statement, []), {
									discard: true
								})
						)
						const services = yield* Layer.build(
							NodeDb.layer({
								login: web,
								reach: reachOf(member, clone.name, { tag: "Direct" }, memberCa),
								credential: { tag: "Password", secret: () => Effect.succeed(Redacted.make("web")) },
								host: { tag: "LongLived" },
								deploymentId: "d_test"
							}).pipe(
								Layer.merge(
									NodeDb.hub({
										login: { name: hubLogin(clone.name), slaMillis: 5_000 },
										reach: {
											tag: "Socket",
											directory: member.socket,
											port: member.port,
											database: clone.name
										},
										credential: { tag: "Peer" },
										host: { tag: "LongLived" },
										deploymentId: "d_test"
									})
								)
							)
						)
						const scenario = Effect.scoped(
							Effect.gen(function* () {
								const hub = yield* serveHub(hubProgram(callGate))
								yield* loaded("i_a", "S.1")

								const one = yield* following(hub, "S.1", { tag: "Fresh" }, freshness)
								const two = yield* following(hub, "S.2", { tag: "Fresh" }, freshness)
								const signalled = yield* Queue.unbounded<Option.Option<ReadError | Stale>>()
								yield* Stream.mergeAll(
									[
										signals(
											watched(
												hub,
												titles,
												{ standard: "S.1" },
												who,
												{ tag: "Fresh" },
												itemWhole,
												freshness
											)
										),
										signals(
											watched(
												hub,
												titles,
												{ standard: "S.2" },
												who,
												{ tag: "Fresh" },
												itemWhole,
												freshness
											)
										)
									],
									{ concurrency: "unbounded" }
								).pipe(
									Stream.runForEach((signal) => Queue.offer(signalled, signal)),
									within,
									Effect.orDie,
									Effect.forkScoped
								)
								const opened = yield* Effect.all([
									Queue.take(one.events),
									Queue.take(two.events),
									Queue.take(signalled),
									Queue.take(signalled)
								]).pipe(awaited("the watches' openings"))
								const [open1, open2, openSignal1, openSignal2] = opened
								if (open1.tag !== "Snapshot" || open2.tag !== "Snapshot") {
									return assert.fail("a fresh watch opens with its Snapshot")
								}
								assert.deepEqual(
									[open1.value, open2.value],
									[["t_i_a"], []],
									"each watch opens before the writer"
								)
								yield* Effect.forEach(
									Arr.range(1, 8),
									(i) => loaded(`i_w${i}`, i % 2 === 0 ? "S.2" : "S.1"),
									{ discard: true, concurrency: 2 }
								)
								const final1 = yield* valueOf("S.1")
								const final2 = yield* valueOf("S.2")
								const seen1 = [open1.value, ...(yield* until(one.events, final1))]
								const seen2 = [open2.value, ...(yield* until(two.events, final2))]
								for (const seen of [seen1, seen2]) {
									Arr.forEach(Arr.zip(seen, Arr.drop(seen, 1)), ([before, after]) =>
										assert.ok(
											Arr.every(before, (t) => after.includes(t)),
											"each event's value holds the one before it: no event goes backwards"
										)
									)
								}
								const changes = yield* Effect.all([
									Queue.take(signalled),
									Queue.take(signalled)
								]).pipe(awaited("den's signals of the writer's loads"))
								assert.ok(
									Arr.every([openSignal1, openSignal2, ...changes], Option.isNone),
									"den's signals: the writer's loads reached the merged watches as changes, no error"
								)
								yield* Fiber.interrupt(one.fiber)
								yield* Fiber.interrupt(two.fiber)

								const resumed = yield* following(hub, "S.1", { tag: "Fresh" }, asked)
								const opening = yield* Queue.take(resumed.events).pipe(
									awaited("a fresh watch's Snapshot")
								)
								if (opening.tag !== "Snapshot") {
									return assert.fail("a fresh watch opens with its Snapshot")
								}
								yield* Fiber.interrupt(resumed.fiber)
								yield* loaded("i_gap", "S.1")
								yield* hub.round.pipe(Effect.orDie, awaited("a round"))
								yield* hub.round.pipe(Effect.orDie, awaited("a round"))
								const afterGap = yield* valueOf("S.1")
								assert.ok(afterGap.includes("t_i_gap"), "the gap's load is in the read")
								const back = yield* following(
									hub,
									"S.1",
									{ tag: "Resume", token: opening.token },
									asked
								)
								const first = yield* Queue.take(back.events).pipe(awaited("a resume's first event"))
								assert.deepEqual(
									first.tag === "Resynced" ? first.value : first.tag,
									afterGap,
									"a resume across a gap answers Resynced with the value after it"
								)
								yield* loaded("i_after", "S.1")
								yield* hub.round.pipe(Effect.orDie, awaited("a round"))
								const following1 = yield* valueOf("S.1")
								const caught = yield* until(back.events, following1)
								assert.ok(caught.length >= 1, "the resumed watch follows the hub's rounds")

								yield* hub.round.pipe(Effect.orDie, awaited("a round"))
								const held = yield* superuser(member, clone.name)
								yield* sql(held, "BEGIN", [])
								yield* sql(
									held,
									`INSERT INTO qti."Item" (id, title, standard) VALUES ('i_held', 't_i_held', 'S.1')`,
									[]
								)
								const xact = yield* sql(held, "SELECT pg_current_xact_id()::text", [])
								const x = Arr.getUnsafe(Arr.getUnsafe(xact, 0), 0)
								yield* hub.round.pipe(Effect.orDie, awaited("a round"))
								yield* sql(held, "COMMIT", [])
								yield* sql(owner, `SELECT FROM "__grizzle__Web".watch_gc(pg_current_xact_id())`, [])
								const left = yield* sql(
									owner,
									`SELECT count(*)::text FROM "__grizzle__Web"."ch__Web__Item" WHERE __xact = $1::xid8`,
									[x]
								)
								assert.deepEqual(
									left,
									[["0"]],
									"the collection deleted the held transaction's change row"
								)
								yield* hub.round.pipe(Effect.orDie, awaited("a round"))
								const withHeld = yield* valueOf("S.1")
								assert.ok(
									withHeld.includes("t_i_held"),
									"the held transaction's item is in the read"
								)
								yield* until(back.events, withHeld)
							})
						)
						yield* Effect.provideContext(scenario, services)
					})
				),
		oracle: {
			kind: "specification",
			name: "the read's own value after each write; the resume's value after its gap; the collected row's absence"
		},
		box: "hub.ts's loop over Grizzle.Watch.Hub's printed functions (control) and the generated web fixture's titles read, on PostgreSQL 19",
		kept: [],
		kills: [
			{
				file: "packages/run/src/hub.ts",
				original: "if (wire.bool(exceeded)) {",
				replacement: "if (false) {",
				why: "A round from below the floor would wake only the matched subscriptions, and the collected transaction's item would never reach its watch."
			},
			{
				file: "packages/run/src/hub.ts",
				original:
					"yield* Effect.forEach(exit.value.woken, (s) => Queue.offer(s.wakeups, undefined), {",
				replacement:
					"yield* Effect.forEach([], (s: Subscriber) => Queue.offer(s.wakeups, undefined), {",
				why: "A round that matched a watch would not wake it, and no write after a watch's first read would reach it."
			}
		]
	}
)
