/**
 * A watch on stock PostgreSQL 19, through the runtime's own read path (packages/run/src/watch.ts over the generated
 * `web` fixture's `titles` read, as its author): a fresh watch answers its Snapshot; a wake-up after a change that
 * changes the value answers Changed with the new value, and one after a change outside it answers nothing; a token of
 * another plan answers Stale. A resume answers Resynced at its own snapshot whether or not anything changed since its
 * token: the events of a resume over a change the subscriber's value does not show, and of one over no change, are the
 * same event (its token aside), so a resume never tells a subscriber that a row it does not see changed.
 *
 * Oracle: the read's own value at each re-read's snapshot; the two resumes' events, compared.
 *
 * Features: the runtime watch (watch.ts).
 */

import {
	Deadline,
	load,
	NodeDb,
	PoolShare,
	principal,
	type QueryDb,
	type WatchEvent,
	type WatchPosition,
	watch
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
import { Array as Arr, Duration, Effect, FileSystem, Layer, Redacted, Result, Stream } from "effect"
import * as Pg from "pg"
import { author, loadItems, titles, web } from "#run-fixtures/web.schema.g.js"
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"

const templateBudgetMillis = 30_000

const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

const installed = Template.database({
	declaredIn: import.meta,
	name: "web-watch",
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

const who = principal(author, { sub: "user_1" })

const within = Deadline.within(Duration.seconds(10))

/** The events of a watch of titles(S.1) from `position`, re-reading once per wake-up. */
const watched = (
	position: WatchPosition,
	wakeups: number
): Effect.Effect<ReadonlyArray<WatchEvent<ReadonlyArray<string>>>, never, QueryDb> =>
	watch(
		titles,
		{ standard: "S.1" },
		who,
		position,
		Stream.range(1, wakeups).pipe(Stream.map(() => undefined))
	).pipe(Stream.take(1 + wakeups), Stream.runCollect, within, Effect.orDie)

const loaded = (id: string, standard: string) =>
	load(loadItems, { items: [{ id, title: `t_${id}`, standard }] }, who).pipe(within, Effect.orDie)

/** An event without its token: what a subscriber can compare across two resumes. */
const shape = (e: WatchEvent<ReadonlyArray<string>>) =>
	e.tag === "Stale" ? { tag: e.tag } : { tag: e.tag, value: e.value }

/** The watch's events hold, and two resumes from one token are indistinguishable whether or not a change happened. */
export const aWatchFollowsItsReadAndAResumeTellsNothingOfUnseenChanges = property.exhaust(
	finite((source) =>
		source.draw(element(["a watch of titles(S.1) and two resumes from one token"]))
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
						const services = yield* Layer.build(
							NodeDb.layer({
								login: web,
								reach: reachOf(member, clone.name, { tag: "Direct" }, memberCa),
								credential: { tag: "Password", secret: () => Effect.succeed(Redacted.make("web")) },
								pool: Result.getOrThrow(PoolShare.of(web, 1)),
								deploymentId: "d_test"
							})
						)
						const scenario = Effect.gen(function* () {
							yield* loaded("i_a", "S.1")
							const fresh = yield* watched({ tag: "Fresh" }, 0)
							const [opening] = fresh
							if (opening?.tag !== "Snapshot") {
								return assert.fail("a fresh watch opens with its Snapshot")
							}
							assert.deepEqual(opening.value, ["t_i_a"], "its value is the read's")
							const token = opening.token
							yield* loaded("i_x", "S.2")
							const unseen = yield* watched({ tag: "Resume", token }, 0)
							const unchanged = yield* watched({ tag: "Resume", token }, 0)
							assert.deepEqual(
								Arr.map(unseen, shape),
								Arr.map(unchanged, shape),
								"a resume over a change the value does not show and one over no change answer the same event"
							)
							assert.deepEqual(
								Arr.map(unseen, shape),
								[{ tag: "Resynced", value: ["t_i_a"] }],
								"a resume answers Resynced at its own snapshot"
							)
							const stale = yield* watched(
								{ tag: "Resume", token: { snapshot: token.snapshot, plan: "another plan" } },
								0
							)
							assert.deepEqual(
								Arr.map(stale, shape),
								[{ tag: "Stale" }],
								"a token of another plan answers Stale"
							)
							const following = watch(
								titles,
								{ standard: "S.1" },
								who,
								{ tag: "Fresh" },
								Stream.fromEffect(loaded("i_b", "S.1")).pipe(
									Stream.concat(Stream.fromEffect(loaded("i_y", "S.2"))),
									Stream.map(() => undefined)
								)
							).pipe(Stream.runCollect, within, Effect.orDie)
							const events = yield* following
							assert.deepEqual(
								Arr.map(events, shape),
								[
									{ tag: "Snapshot", value: ["t_i_a"] },
									{ tag: "Changed", value: ["t_i_a", "t_i_b"] }
								],
								"a change the value shows answers Changed; one outside it answers nothing"
							)
						})
						yield* Effect.provideContext(scenario, services)
					})
				),
		oracle: {
			kind: "specification",
			name: "the read's own value at each re-read's snapshot; the two resumes' events, compared"
		},
		box: "watch.ts over the generated web fixture's titles read, on PostgreSQL 19",
		kept: [],
		kills: [
			{
				file: "packages/run/src/watch.ts",
				original: ': { tag: "Resynced", value: first.value, token: first.token }',
				replacement: ': { tag: "Snapshot", value: first.value, token: first.token }',
				why: "A resume that answered as a fresh watch would not tell the subscriber its value was resynced."
			},
			{
				file: "packages/run/src/watch.ts",
				original: "Equal.equals(last, next.value)",
				replacement: "false",
				why: "A wake-up after a change outside the value would answer Changed with the same value."
			}
		]
	}
)
