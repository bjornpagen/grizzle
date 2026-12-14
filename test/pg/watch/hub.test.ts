/**
 * The blind watch hub on stock PostgreSQL 19: the hub's login holds EXECUTE on two SECURITY DEFINER functions of the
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
import { Array as Arr, Effect, String as Str } from "effect"
import * as Pg from "pg"
import { hubLogin, hubSetup } from "#test/pg/watch/hub.fixtures.ts"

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

/** One hub round: a REPEATABLE READ READ ONLY transaction calling watch_poll; its snapshot and matched pairs. */
const round = (
	hub: Pg.Client,
	previous: string,
	ids: ReadonlyArray<string>,
	tags: ReadonlyArray<string>,
	wholeIds: ReadonlyArray<string>
) =>
	Effect.gen(function* () {
		yield* rowsOf(hub, "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY", [])
		const got = yield* rowsOf(
			hub,
			"SELECT s2::text, floor_exceeded::text, array_to_string(matched, ','), array_to_string(xids, ',') FROM app_internals.watch_poll($1::pg_snapshot, $2::int8[], $3::int8[], $4::int8[])",
			[
				previous,
				`{${Arr.join(ids, ",")}}`,
				`{${Arr.join(tags, ",")}}`,
				`{${Arr.join(wholeIds, ",")}}`
			]
		)
		yield* rowsOf(hub, "COMMIT", [])
		const [s2, exceeded, matched, xids] = got[0] ?? []
		return {
			s2: s2 ?? "none",
			exceeded: exceeded ?? "none",
			matched: matched === undefined || matched === "" ? [] : Str.split(matched, ","),
			xids: xids === undefined || xids === "" ? [] : Str.split(xids, ",")
		}
	})

/** The hub detects exactly the subscriptions a committed change touched, and holds no other privilege. */
export const theBlindHubDetectsExactlyAndHoldsNoOtherPrivilege = property.exhaust(
	finite((source) => source.draw(element(["a hub round over routed and whole subscriptions"]))),
	{
		needs: { db: Database.fresh(empty) },
		situations: [],
		check:
			({ db }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const owner = yield* session(as(clone.member, clone.name, bootstrapSuperuser()))
						yield* Effect.acquireRelease(
							Effect.forEach(hubSetup(clone.name), (statement) => rowsOf(owner, statement, []), {
								discard: true
							}),
							() =>
								Effect.forEach(
									[
										"DROP SCHEMA app_internals CASCADE",
										`DROP ROLE "${hubLogin(clone.name)}"`,
										`DROP ROLE "${clone.name}_internals"`
									],
									(statement) => ran(owner, statement, []),
									{ discard: true }
								)
						)
						const hub = yield* session(as(clone.member, clone.name, hubLogin(clone.name)))
						const writer = owner
						const first = yield* rowsOf(hub, "SELECT pg_current_snapshot()::text", [])
						const s1 = first[0]?.[0] ?? "none"
						yield* rowsOf(writer, "BEGIN", [])
						yield* rowsOf(
							writer,
							'INSERT INTO app_internals."ch__Web__Tag" (__xact, tag) VALUES (pg_current_xact_id(), 10)',
							[]
						)
						const xa = yield* rowsOf(writer, "SELECT pg_current_xact_id()::text", [])
						yield* rowsOf(writer, "COMMIT", [])
						yield* rowsOf(writer, "BEGIN", [])
						yield* rowsOf(
							writer,
							'INSERT INTO app_internals."ch__Web__Tag" (__xact, tag) VALUES (pg_current_xact_id(), 20)',
							[]
						)
						yield* rowsOf(
							writer,
							'INSERT INTO app_internals."ch__Web__Item" (__xact) VALUES (pg_current_xact_id())',
							[]
						)
						const xb = yield* rowsOf(writer, "SELECT pg_current_xact_id()::text", [])
						yield* rowsOf(writer, "COMMIT", [])
						const r1 = yield* round(hub, s1, ["1", "2", "3"], ["10", "20", "30"], ["4"])
						assertThat(
							Arr.zipWith(r1.matched, r1.xids, (m, x) => `${m}@${x}`),
							multisetOf([
								`1@${xa[0]?.[0] ?? ""}`,
								`2@${xb[0]?.[0] ?? ""}`,
								`4@${xb[0]?.[0] ?? ""}`
							])
						)
						assert.equal(r1.exceeded, "false", "no floor passed")
						const r2 = yield* round(hub, r1.s2, ["1", "2", "3"], ["10", "20", "30"], ["4"])
						assert.deepEqual(r2.matched, [], "the next round reads no transaction twice")
						for (const forbidden of [
							`SELECT tag FROM app_internals."ch__Web__Tag"`,
							`DELETE FROM app_internals."ch__Web__Tag"`,
							`SELECT watch_floor FROM app_internals.installation`,
							`UPDATE app_internals.installation SET watch_floor = '0'`
						]) {
							const d = yield* ran(hub, forbidden, [])
							assert.deepEqual(
								d,
								{ kind: "failed", sqlstate: "42501" },
								`the hub may not: ${forbidden}`
							)
						}
						const before = yield* rowsOf(
							owner,
							"SELECT watch_floor::text FROM app_internals.installation",
							[]
						)
						yield* rowsOf(hub, "SELECT app_internals.watch_gc($1::xid8)", [xb[0]?.[0] ?? "0"])
						const after = yield* rowsOf(
							owner,
							"SELECT watch_floor::text FROM app_internals.installation",
							[]
						)
						const left = yield* rowsOf(
							owner,
							`SELECT count(*)::text FROM app_internals."ch__Web__Tag"`,
							[]
						)
						assert.ok(
							BigInt(after[0]?.[0] ?? "0") >= BigInt(before[0]?.[0] ?? "0"),
							"the floor rises"
						)
						assert.equal(
							left[0]?.[0],
							"1",
							"gc deleted the change row below the floor and kept the one at it"
						)
						yield* rowsOf(hub, "SELECT app_internals.watch_gc($1::xid8)", ["1"])
						const unchanged = yield* rowsOf(
							owner,
							"SELECT watch_floor::text FROM app_internals.installation",
							[]
						)
						assert.deepEqual(unchanged, after, "a lower window never lowers the floor")
						const r3 = yield* round(hub, s1, ["1"], ["10"], [])
						assert.equal(r3.exceeded, "true", "a round from below the floor is told so (Resynced)")
					})
				),
		oracle: {
			kind: "specification",
			name: "the change rows each writer appended, by route value and transaction; the floor's history"
		},
		box: "the blind hub's watch_poll and watch_gc over one routed and one whole change table",
		kept: [],
		kills: []
	}
)
