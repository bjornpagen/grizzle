/**
 * The blind watch hub on stock PostgreSQL 19, its two functions exactly as Grizzle.Watch.Hub prints them (the watch
 * test's `print-hub`, over the e2e watches: itemsByTag routed by tag, copies whole): the hub's login holds EXECUTE on two SECURITY DEFINER functions of the
 * installation's internals role and nothing else. `watch_poll(previous snapshot, subscriptions)` answers, in the
 * caller's REPEATABLE READ snapshot S2, exactly the subscriptions whose route values a transaction committed between
 * the previous snapshot and S2 touched, with those transactions; `watch_gc(window)` raises the installation's floor
 * and deletes change rows below it, in one call, and never lowers it. The hub's login cannot read a change table, its
 * route values, or the floor, and cannot delete a change row except through `watch_gc`.
 *
 * Oracle: the change rows each writer appended, by its route value and its transaction; the floor's history.
 *
 * Features: the watch hub (blind: detection only, least privilege).
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, Stream, String as Str } from "effect"
import { ChildProcess } from "effect/process"
import * as Pg from "pg"
import {
	hubLogin,
	hubSetup,
	hubTeardown,
	type PrintedFunction
} from "#test/pg/watch/hub.fixtures.ts"

const watchTest = new URL(
	"../../../compiler/ir/test/build/exec/grizzle-watch-test",
	import.meta.url
).pathname
const watchTestDirectory = new URL("../../../compiler/ir/test", import.meta.url).pathname

/** The hub's two functions as the watch test prints them. */
const printedHub = Effect.scoped(
	Effect.gen(function* () {
		const handle = yield* ChildProcess.make(watchTest, ["print-hub"], { cwd: watchTestDirectory })
		const text = yield* handle.stdout.pipe(Stream.decodeText(), Stream.mkString)
		const exit = yield* handle.exitCode
		assert.equal(Number(exit), 0, `the watch test printed no hub: ${text}`)
		const lines = Arr.filter(Str.split(text, "\n"), Str.isNonEmpty)
		const fnOf = (name: string): PrintedFunction => {
			const line = Arr.findFirst(lines, Str.startsWith(`${name}\t`))
			if (line._tag === "None") {
				return assert.fail(`no printed ${name}`)
			}
			const [, params, out, body] = Str.split(line.value, "\t")
			return { params: params ?? "", out: out ?? "", body: body ?? "" }
		}
		return { poll: fnOf("poll"), gc: fnOf("gc") }
	})
).pipe(Effect.orDie)

const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "watch-hub",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const as = (member: PgMember, database: string, user: string): Pg.ClientConfig => ({
	host: member.socket,
	port: member.port,
	user,
	database,
	types: { getTypeParser: () => (text: string) => text }
})

const session = (config: Pg.ClientConfig) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client(config)
			return client.connect().then(() => client)
		}),
		(client) => Effect.promise(() => client.end())
	)

type Done =
	| { readonly kind: "rows"; readonly rows: ReadonlyArray<ReadonlyArray<string>> }
	| { readonly kind: "failed"; readonly sqlstate: string }

const ran = (client: Pg.Client, sql: string, values: ReadonlyArray<string>): Effect.Effect<Done> =>
	Effect.promise(() =>
		client.query({ text: sql, values: [...values], rowMode: "array" }).then(
			(result): Done => ({
				kind: "rows",
				rows: Arr.map(result.rows, (row: ReadonlyArray<unknown>) =>
					Arr.map(row, (cell) => (typeof cell === "string" ? cell : "NULL"))
				)
			}),
			(error: unknown): Done => ({
				kind: "failed",
				sqlstate:
					typeof error === "object" &&
					error !== null &&
					"code" in error &&
					typeof error.code === "string"
						? error.code
						: "none"
			})
		)
	)

const rowsOf = (client: Pg.Client, sql: string, values: ReadonlyArray<string>) =>
	Effect.map(ran(client, sql, values), (d) =>
		d.kind === "rows" ? d.rows : assert.fail(`${sql}: ${d.sqlstate}`)
	)

/** A round's subscriptions, by the printed poll's scans: Tag by tag (ids and tags), Item whole, Tag whole. */
interface Subscriptions {
	readonly tagIds: ReadonlyArray<string>
	readonly tags: ReadonlyArray<string>
	readonly itemIds: ReadonlyArray<string>
	readonly anyTagIds: ReadonlyArray<string>
}

const arrayText = (xs: ReadonlyArray<string>): string => `{${Arr.join(xs, ",")}}`

/** One hub round: a REPEATABLE READ READ ONLY transaction calling watch_poll; its snapshot and matched pairs. */
const round = (hub: Pg.Client, previous: string, subs: Subscriptions) =>
	Effect.gen(function* () {
		yield* rowsOf(hub, "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY", [])
		const got = yield* rowsOf(
			hub,
			`SELECT c__0::text, c__1::text, array_to_string(c__2, ','), array_to_string(c__3, ',') FROM "__grizzle__Web".watch_poll($1::pg_snapshot, $2::int8[], $3::text[], $4::int8[], $5::int8[])`,
			[
				previous,
				arrayText(subs.tagIds),
				arrayText(subs.tags),
				arrayText(subs.itemIds),
				arrayText(subs.anyTagIds)
			]
		)
		yield* rowsOf(hub, "COMMIT", [])
		const [s2, exceeded, matched, xids] = got[0] ?? []
		const ms = matched === undefined || matched === "" ? [] : Str.split(matched, ",")
		const xs = xids === undefined || xids === "" ? [] : Str.split(xids, ",")
		return {
			s2: s2 ?? "none",
			exceeded: exceeded ?? "none",
			pairs: Arr.zipWith(ms, xs, (m, x) => `${m}@${x}`)
		}
	})

const subscriptions: Subscriptions = {
	tagIds: ["1", "2", "3"],
	tags: ["a", "b", "c"],
	itemIds: ["4"],
	anyTagIds: ["5"]
}

/** A writer's transaction: its statements, then its xid. */
const written = (writer: Pg.Client, statements: ReadonlyArray<string>) =>
	Effect.gen(function* () {
		yield* rowsOf(writer, "BEGIN", [])
		yield* Effect.forEach(statements, (statement) => rowsOf(writer, statement, []), {
			discard: true
		})
		const x = yield* rowsOf(writer, "SELECT pg_current_xact_id()::text", [])
		return x[0]?.[0] ?? "none"
	})

const tagChanged = (tag: string): string =>
	`INSERT INTO "__grizzle__Web"."ch__Web__Tag" (__xact, "tag") VALUES (pg_current_xact_id(), '${tag}')`

/** The hub detects exactly the subscriptions a committed change touched, and holds no other privilege. */
export const theBlindHubDetectsExactlyAndHoldsNoOtherPrivilege = property.exhaust(
	finite((source) => source.draw(element(["the printed hub over routed and whole subscriptions"]))),
	{
		needs: { db: Database.fresh(empty) },
		situations: [],
		check:
			({ db }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const { poll, gc } = yield* printedHub
						const owner = yield* session(as(clone.member, clone.name, bootstrapSuperuser()))
						yield* Effect.acquireRelease(
							Effect.forEach(
								hubSetup(clone.name, poll, gc),
								(statement) => rowsOf(owner, statement, []),
								{
									discard: true
								}
							),
							() =>
								Effect.forEach(hubTeardown(clone.name), (statement) => ran(owner, statement, []), {
									discard: true
								})
						)
						const hub = yield* session(as(clone.member, clone.name, hubLogin(clone.name)))
						const writer = yield* session(as(clone.member, clone.name, bootstrapSuperuser()))
						const held = yield* session(as(clone.member, clone.name, bootstrapSuperuser()))
						const first = yield* rowsOf(hub, "SELECT pg_current_snapshot()::text", [])
						const s1 = first[0]?.[0] ?? "none"
						const xa = yield* written(writer, [tagChanged("a")])
						yield* rowsOf(writer, "COMMIT", [])
						const xb = yield* written(writer, [
							tagChanged("b"),
							`INSERT INTO "__grizzle__Web"."ch__Web__Item" (__xact) VALUES (pg_current_xact_id())`
						])
						yield* rowsOf(writer, "COMMIT", [])
						const xc = yield* written(held, [tagChanged("c")])
						const r1 = yield* round(hub, s1, subscriptions)
						assertThat(
							r1.pairs,
							multisetOf([`1@${xa}`, `5@${xa}`, `2@${xb}`, `4@${xb}`, `5@${xb}`])
						)
						assert.equal(r1.exceeded, "false", "no floor passed")
						yield* rowsOf(held, "COMMIT", [])
						const r2 = yield* round(hub, r1.s2, subscriptions)
						assertThat(r2.pairs, multisetOf([`3@${xc}`, `5@${xc}`]))
						const r3 = yield* round(hub, r2.s2, subscriptions)
						assert.deepEqual(r3.pairs, [], "the next round reads no transaction twice")
						for (const forbidden of [
							`SELECT "tag" FROM "__grizzle__Web"."ch__Web__Tag"`,
							`DELETE FROM "__grizzle__Web"."ch__Web__Tag"`,
							`SELECT "watchFloor" FROM "__grizzle__Web".installation`,
							`UPDATE "__grizzle__Web".installation SET "watchFloor" = '0'`
						]) {
							const d = yield* ran(hub, forbidden, [])
							assert.deepEqual(
								d,
								{ kind: "failed", sqlstate: "42501" },
								`the hub may not: ${forbidden}`
							)
						}
						const floorOf = Effect.map(
							rowsOf(owner, `SELECT "watchFloor"::text FROM "__grizzle__Web".installation`, []),
							(rs) => rs[0]?.[0] ?? "0"
						)
						const before = yield* floorOf
						yield* rowsOf(hub, `SELECT "__grizzle__Web".watch_gc($1::xid8)`, [xb])
						const after = yield* floorOf
						const left = yield* rowsOf(
							owner,
							`SELECT count(*)::text FROM "__grizzle__Web"."ch__Web__Tag"`,
							[]
						)
						assert.ok(BigInt(after) >= BigInt(before), "the floor rises")
						assert.equal(
							left[0]?.[0],
							"2",
							"gc deleted the change row below the floor and kept those at and above it"
						)
						yield* rowsOf(hub, `SELECT "__grizzle__Web".watch_gc($1::xid8)`, ["1"])
						const unchanged = yield* floorOf
						assert.equal(unchanged, after, "a lower window never lowers the floor")
						const r4 = yield* round(hub, s1, subscriptions)
						assert.equal(r4.exceeded, "true", "a round from below the floor is told so (Resynced)")
					})
				),
		oracle: {
			kind: "specification",
			name: "the change rows each writer appended, by route value and transaction; the floor's history"
		},
		box: "Grizzle.Watch.Hub's printed watch_poll and watch_gc over the e2e watches' routed and whole change tables",
		kept: [],
		kills: []
	}
)
