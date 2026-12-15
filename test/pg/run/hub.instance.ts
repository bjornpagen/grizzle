/**
 * The generated hub's scenario (test/pg/run/hub.test.ts), as a child Node process runs it over the module `grizzle
 * generate` wrote for the e2e fixture with a watch of itemsByTag, imported by its program as an application imports
 * it and handed to `runGeneratedHub`: its login `site` and role `visitor`, the read itemsByTag, the write tagItems and
 * the hub `Web$Hub`, run as they are by NodeDb.layer, NodeDb.hub and serveHub. Its database is its environment's
 * (PGHOST, PGPORT, PGDATABASE; PGUSER the cluster's superuser, who inserts the items and moves the installation); a
 * failed assertion ends the process nonzero, its message on its standard error.
 */
import {
	Deadline,
	type Hub,
	type HubError,
	type HubHandle,
	type Login,
	NodeDb,
	principal,
	type Read,
	read,
	type Role,
	type Route,
	serveHub,
	type WatchEvent,
	type Write,
	watched,
	write
} from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Config, Duration, Effect, Fiber, Layer, Option, Queue, Stream } from "effect"
import * as Pg from "pg"
import { begin, query, readRole, writeFunction } from "#test/pg/cli/cli.fixtures.ts"

/** An item's row as itemsByTag answers it. */
interface Titled {
	readonly id: string
	readonly title: string
}

/** The generated module's exports this case runs, as its declarations type them. */
interface WebModule {
	readonly site: Login<
		"l__Web__site",
		{ readonly visitor: Role<"l__Web__site", "visitor", Readonly<Record<string, never>>> }
	>
	readonly itemsByTag: Read<
		{ readonly tag: string },
		ReadonlyArray<Titled>,
		"l__Web__site",
		"visitor"
	>
	readonly tagItems: Write<
		{ readonly tags: ReadonlyArray<{ readonly item: string; readonly tag: string }> },
		Readonly<Record<string, never>>,
		{ readonly "constraint Web.taggedItem": { readonly item: string; readonly tag: string } },
		"l__Web__site",
		"visitor"
	>
	readonly Web$Hub: Hub
}

/** itemsByTag(tag)'s routes, in the generated hub's polled scans: Tag by its tag, then Item whole. */
const routesOf = (tag: string): ReadonlyArray<Route> => [
	{ scan: 0, values: [tag] },
	{ scan: 1, values: [] }
]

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

type Event = WatchEvent<ReadonlyArray<Titled>>

/** The items of a value, by id. */
const idsOf = (value: ReadonlyArray<Titled>): ReadonlyArray<string> => Arr.map(value, (t) => t.id)

/** den's `signals`: a change for every event that carries a value, and the watch's error for an error. */
const signals = <E, R>(events: Stream.Stream<Event, E, R>) =>
	events.pipe(
		Stream.filter((e) => e.tag !== "Stale"),
		Stream.map((): Option.Option<E> => Option.none()),
		Stream.catch((e) => Stream.make(Option.some(e)))
	)

/** A client of the environment's database as its superuser, every cell its text, ended with the scope. */
const superuser = Effect.acquireRelease(
	Effect.promise(() => {
		const c = new Pg.Client({ types: { getTypeParser: () => (text: string) => text } })
		return c.connect().then(() => c)
	}),
	(c) => Effect.promise(() => c.end())
)

/** The scenario over the generated module `m`, in the environment's database. */
const scenarioOf = (m: WebModule) =>
	Effect.gen(function* () {
		const owner = yield* superuser
		yield* query(
			owner,
			`INSERT INTO "Web"."Item" (id, title) VALUES ${Arr.join(
				Arr.map(Arr.range(1, 12), (k) => `('i${k}', 't${k}')`),
				", "
			)}`
		)
		const env = yield* Config.all({
			directory: Config.String("PGHOST"),
			port: Config.Port("PGPORT"),
			database: Config.String("PGDATABASE")
		}).pipe(Effect.orDie)
		const reach = { tag: "Socket", ...env } as const
		const services = yield* Layer.build(
			NodeDb.layer({
				login: m.site,
				reach,
				credential: { tag: "Peer" },
				host: { tag: "LongLived" },
				deploymentId: "d_test"
			}).pipe(
				Layer.merge(
					NodeDb.hub({
						hub: m.Web$Hub,
						reach,
						credential: { tag: "Peer" },
						host: { tag: "LongLived" },
						deploymentId: "d_test"
					})
				)
			)
		)
		const who = principal(m.site.roles.visitor, {})
		const tagged = (item: string, tag: string) =>
			write(m.tagItems, { tags: [{ item, tag }] }, who).pipe(within, Effect.orDie)
		const valueOf = (tag: string) => read(m.itemsByTag, { tag }, who).pipe(within, Effect.orDie)
		/** A watch of itemsByTag(tag) through `hub`, its events into a queue, running in the scope. */
		const following = (
			hub: HubHandle,
			tag: string,
			position: Parameters<typeof watched>[4],
			declared: Duration.Duration
		) =>
			Effect.gen(function* () {
				const events = yield* Queue.unbounded<Event>()
				const fiber = yield* watched(
					hub,
					m.itemsByTag,
					{ tag },
					who,
					position,
					routesOf(tag),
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
		const until = (events: Queue.Queue<Event>, want: ReadonlyArray<Titled>) =>
			Effect.gen(function* () {
				const seen: Array<ReadonlyArray<Titled>> = []
				for (;;) {
					const e = yield* Queue.take(events)
					if (e.tag === "Stale") {
						return assert.fail("a watch of the read's own plan is never Stale")
					}
					seen.push(e.value)
					if (Arr.join(idsOf(e.value), ",") === Arr.join(idsOf(want), ",")) {
						return seen
					}
				}
			}).pipe(awaited("an event of the read's value"))
		/** A round's failure, as the hub's error. */
		const failedRound = (hub: HubHandle) => hub.round.pipe(Effect.flip, awaited("a failed round"))
		const internals = `"__grizzle__Web"`
		const writeFn = yield* writeFunction(owner, "Web")
		const role = yield* readRole(owner, "Web")

		const scenario = Effect.scoped(
			Effect.gen(function* () {
				const hub = yield* serveHub
				yield* tagged("i1", "a")

				const one = yield* following(hub, "a", { tag: "Fresh" }, freshness)
				const two = yield* following(hub, "b", { tag: "Fresh" }, freshness)
				const signalled = yield* Queue.unbounded<Option.Option<unknown>>()
				yield* Stream.mergeAll(
					[
						signals(
							watched(
								hub,
								m.itemsByTag,
								{ tag: "a" },
								who,
								{ tag: "Fresh" },
								routesOf("a"),
								freshness
							)
						),
						signals(
							watched(
								hub,
								m.itemsByTag,
								{ tag: "b" },
								who,
								{ tag: "Fresh" },
								routesOf("b"),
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
				const [open1, open2, openSignal1, openSignal2] = yield* Effect.all([
					Queue.take(one.events),
					Queue.take(two.events),
					Queue.take(signalled),
					Queue.take(signalled)
				]).pipe(awaited("the watches' openings"))
				if (open1.tag !== "Snapshot" || open2.tag !== "Snapshot") {
					return assert.fail("a fresh watch opens with its Snapshot")
				}
				assert.deepEqual(
					[idsOf(open1.value), idsOf(open2.value)],
					[["i1"], []],
					"each watch opens before the writer"
				)
				yield* Effect.forEach(Arr.range(2, 9), (k) => tagged(`i${k}`, k % 2 === 0 ? "b" : "a"), {
					discard: true,
					concurrency: 2
				})
				const final1 = yield* valueOf("a")
				const final2 = yield* valueOf("b")
				const seen1 = [open1.value, ...(yield* until(one.events, final1))]
				const seen2 = [open2.value, ...(yield* until(two.events, final2))]
				for (const seen of [seen1, seen2]) {
					Arr.forEach(Arr.zip(seen, Arr.drop(seen, 1)), ([before, after]) =>
						assert.ok(
							Arr.every(idsOf(before), (t) => idsOf(after).includes(t)),
							"each event's value holds the one before it: no event goes backwards"
						)
					)
				}
				const changes = yield* Effect.all([Queue.take(signalled), Queue.take(signalled)]).pipe(
					awaited("den's signals of the writer's tags")
				)
				assert.ok(
					Arr.every([openSignal1, openSignal2, ...changes], Option.isNone),
					"den's signals: the writer's tags reached the merged watches as changes, no error"
				)
				yield* Fiber.interrupt(one.fiber)
				yield* Fiber.interrupt(two.fiber)

				const resumed = yield* following(hub, "a", { tag: "Fresh" }, asked)
				const opening = yield* Queue.take(resumed.events).pipe(awaited("a fresh watch's Snapshot"))
				if (opening.tag !== "Snapshot") {
					return assert.fail("a fresh watch opens with its Snapshot")
				}
				yield* Fiber.interrupt(resumed.fiber)
				yield* tagged("i10", "a")
				yield* hub.round.pipe(Effect.orDie, awaited("a round"))
				yield* hub.round.pipe(Effect.orDie, awaited("a round"))
				const afterGap = yield* valueOf("a")
				assert.ok(idsOf(afterGap).includes("i10"), "the gap's tag is in the read")
				const back = yield* following(hub, "a", { tag: "Resume", token: opening.token }, asked)
				const first = yield* Queue.take(back.events).pipe(awaited("a resume's first event"))
				assert.deepEqual(
					first.tag === "Resynced" ? idsOf(first.value) : first.tag,
					idsOf(afterGap),
					"a resume across a gap answers Resynced with the value after it"
				)
				yield* tagged("i11", "a")
				yield* hub.round.pipe(Effect.orDie, awaited("a round"))
				yield* until(back.events, yield* valueOf("a"))

				yield* hub.round.pipe(Effect.orDie, awaited("a round"))
				const held = yield* superuser
				yield* begin(held, role)
				yield* query(held, `SELECT ${writeFn}(ARRAY['i12']::"Web"."ItemId"[], ARRAY['a']::text[])`)
				const [x] = yield* query(held, "SELECT pg_catalog.pg_current_xact_id()::text")
				yield* hub.round.pipe(Effect.orDie, awaited("a round"))
				yield* query(held, "COMMIT")
				yield* query(owner, `SELECT ${internals}.watch_gc(pg_catalog.pg_current_xact_id())`)
				assert.deepEqual(
					yield* query(
						owner,
						`SELECT count(*) FROM ${internals}."ch__Web__Tag" WHERE __xact = '${x}'`
					),
					["0"],
					"the collection deleted the held transaction's change row"
				)
				yield* hub.round.pipe(Effect.orDie, awaited("a round"))
				const withHeld = yield* valueOf("a")
				assert.ok(idsOf(withHeld).includes("i12"), "the held transaction's item is in the read")
				yield* until(back.events, withHeld)

				const ending = yield* watched(
					hub,
					m.itemsByTag,
					{ tag: "a" },
					who,
					{ tag: "Fresh" },
					routesOf("a"),
					asked
				).pipe(Stream.runDrain, within, Effect.flip, Effect.forkScoped)
				yield* hub.round.pipe(Effect.orDie, awaited("a round"))
				yield* query(owner, `DROP FUNCTION ${internals}.watch_poll`)
				const fault: HubError = yield* failedRound(hub)
				assert.ok(
					fault._tag === "EngineFault" && fault.sqlstate === "42883",
					`a hub statement refused on an installation that still serves the hub's member is an EngineFault naming 42883, not ${fault._tag}`
				)
				yield* query(owner, `SELECT ${internals}.transition('ready', 'migrating')`)
				const stale: HubError = yield* failedRound(hub)
				assert.ok(
					stale._tag === "Stale" && stale.reason === "Migrating",
					`the same failure once the fence's diagnosis says Migrating is Stale Migrating, not ${stale._tag}`
				)
				const ended = yield* Fiber.join(ending).pipe(awaited("the watch's end"))
				assert.ok(ended._tag === "Stale", "a watch of a hub that ended Stale ends Stale")
			})
		)
		yield* Effect.provideContext(scenario, services)
	})

/** Runs the scenario over the generated module `m`; rejects on a failed assertion. */
export const runGeneratedHub = (m: WebModule): Promise<void> =>
	scenarioOf(m).pipe(Effect.scoped, Effect.runPromise)
