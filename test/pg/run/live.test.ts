/**
 * The live read against PostgreSQL 19 (packages/run's LiveLeader and watch): a watch of every item (the web fixture's
 * itemsLive) on a fresh clone of its installation, its leader streaming the installation's slot, then a drawn sequence
 * of loads; after each load the rows the watch holds (its upserts less its removals) come to equal the items the
 * model holds, and the watch answered Ready once, after its snapshot. A watch that ends (its leader failed) ends the case
 * as a failure, never a wait.
 *
 * Oracle: a model, the items every applied load added, by id.
 *
 * Features: an empty snapshot, a load the watch sees, a load refused (no change to see).
 */

import {
	Deadline,
	LiveLeader,
	load,
	NodeDb,
	principal,
	type ReadError,
	watch,
	type LiveEvent
} from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { type Reached } from "@bjornpagen/testing/features"
import { array, element, type Gen, int } from "@bjornpagen/testing/gen"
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
	FileSystem,
	Layer,
	Option,
	Queue,
	Redacted,
	Stream
} from "effect"
import * as Pg from "pg"
import { author, type Item, itemsLive, loadItems, web } from "#run-fixtures/web.schema.g.js"

/**
 * The CPU a worker may spend opening the installation's template: one install of a few dozen statements.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of web.install.sql on one member
 * @guards a build that hangs or grows holds a worker without bound
 */
const templateBudgetMillis = 30_000

const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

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
	name: "web live",
	content: "packages/run/test/fixtures/web.install.sql",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const sql = yield* Effect.orDie(fs.readFileString(installFile))
			yield* Effect.acquireUseRelease(
				Effect.promise(() => superuserClient(target.member, target.name)),
				(client) => Effect.promise(() => client.query(sql)),
				(client) => Effect.promise(() => client.end())
			)
		})
})

const ids = ["i_a", "i_b", "i_c", "i_d", "i_e", "i_f"] as const

const itemGen: Gen<Item> = (source) => ({
	id: source.draw(element(ids)),
	title: `t${source.draw(int(0, 9))}`,
	standard: "S.1"
})

const loadsGen: Gen<ReadonlyArray<ReadonlyArray<Item>>> = array(
	array(itemGen, { min: 1, max: 2 }),
	{ min: 1, max: 4 }
)

type Situation = "an empty snapshot" | "a load the watch sees" | "a load refused"

/**
 * Drops the installation's slot once its leader's walsender has let it go: a slot pins its database, which the clone's
 * drop would otherwise wait on.
 */
const dropSlot = (member: PgMember, database: string): Effect.Effect<void> =>
	awaitFact(
		Effect.acquireUseRelease(
			Effect.promise(() => superuserClient(member, database)),
			(client) =>
				Effect.promise(() =>
					client.query({
						text: "SELECT pg_drop_replication_slot(slot_name) FROM pg_replication_slots WHERE slot_name = 'grizzle_qti' AND NOT active",
						rowMode: "array"
					})
				),
			(client) => Effect.promise(() => client.end())
		).pipe(
			Effect.flatMap(() =>
				Effect.acquireUseRelease(
					Effect.promise(() => superuserClient(member, database)),
					(client) =>
						Effect.promise(() =>
							client.query<[string]>({
								text: "SELECT count(*)::text FROM pg_replication_slots WHERE slot_name = 'grizzle_qti'",
								rowMode: "array"
							})
						),
					(client) => Effect.promise(() => client.end())
				)
			),
			Effect.map((r): Option.Option<void> =>
				r.rows[0]?.[0] === "0" ? Option.some(undefined) : Option.none()
			)
		)
	)

/** The rows a watch holds after its events: upserted less removed, by key. */
const heldAfter = (
	held: ReadonlyMap<string, string>,
	event: LiveEvent<{ readonly id: string; readonly title: string }>
) => {
	const next = new Map(held)
	if (event.tag === "Upsert") {
		next.set(event.row.id, event.row.title)
	} else if (event.tag === "Remove") {
		next.delete(event.key)
	}
	return next
}

/** After every load, the rows a live watch holds come to equal the items the model holds. */
export const afterEveryLoadTheRowsALiveWatchHoldsComeToEqualTheItemsTheModelHolds =
	property.explore(loadsGen, {
		needs: { db: Database.fresh(installed) },
		situations: [
			"an empty snapshot",
			"a load the watch sees",
			"a load refused"
		] satisfies ReadonlyArray<Reached<Situation>>,
		check:
			({ db }, c: Case<Situation>) =>
			(loads) =>
				Effect.scoped(
					Effect.gen(function* () {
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
						yield* Effect.addFinalizer(() => dropSlot(member, clone.name))
						yield* Effect.acquireUseRelease(
							Effect.promise(() => superuserClient(member, clone.name)),
							(client) =>
								Effect.promise(() =>
									client.query(
										`GRANT USAGE ON SCHEMA qti TO ${member.owner}; GRANT SELECT ON ALL TABLES IN SCHEMA qti TO ${member.owner}`
									)
								),
							(client) => Effect.promise(() => client.end())
						)
						const leader = LiveLeader.layer({
							login: web,
							connection: as(member.owner, Redacted.value(member.password))
						})
						const services = yield* NodeDb.layer({
							login: web,
							connection: as("l_qti_web", "web"),
							deploymentId: "d_test"
						}).pipe(
							Layer.merge(leader),
							Layer.build,
							waitingOn(
								"the transactions running on the member, which the leader's CREATE_REPLICATION_SLOT waits out before its layer is built"
							)
						)
						const who = principal(author, { sub: "user_1" })
						const events = yield* Queue.unbounded<
							LiveEvent<{ readonly id: string; readonly title: string }>,
							ReadError | Cause.Done
						>()
						yield* watch(itemsLive, {}, who, Duration.seconds(10)).pipe(
							Stream.runIntoQueue(events),
							Effect.provideContext(services),
							Effect.forkScoped
						)
						const state: { held: ReadonlyMap<string, string>; readies: number } = {
							held: new Map(),
							readies: 0
						}
						const caughtUp = (expected: ReadonlyMap<string, string>): boolean =>
							state.held.size === expected.size &&
							Arr.every([...expected], ([k, v]) => state.held.get(k) === v)
						const settled = (expected: ReadonlyMap<string, string>) =>
							Effect.gen(function* () {
								while (state.readies === 0 || !caughtUp(expected)) {
									const event = yield* Effect.orDie(Queue.take(events))
									if (event.tag === "Ready") {
										state.readies += 1
									} else {
										state.held = heldAfter(state.held, event)
									}
								}
							})
						const model = new Map<string, string>()
						yield* settled(model)
						c.note("an empty snapshot")
						for (const items of loads) {
							const batch = Arr.map(items, (i) => i.id)
							const fresh =
								new Set(batch).size === batch.length && Arr.every(batch, (id) => !model.has(id))
							const ran = yield* load(loadItems, { items }, who).pipe(
								Deadline.within(Duration.seconds(10)),
								Effect.provideContext(services),
								Effect.result
							)
							assert.equal(
								ran._tag === "Success",
								fresh,
								"a load of fresh ids applies, one repeating an id is refused"
							)
							if (fresh) {
								for (const i of items) {
									model.set(i.id, i.title)
								}
								c.note("a load the watch sees")
							} else {
								c.note("a load refused")
							}
							yield* settled(model)
						}
						assert.equal(state.readies, 1, "Ready once, after the snapshot")
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "a model of the items every applied load added"
		},
		kept: [],
		kills: []
	})
