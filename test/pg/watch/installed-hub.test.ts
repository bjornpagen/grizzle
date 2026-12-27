/**
 * The watch hub an installation's engine installs, on stock PostgreSQL 19: the e2e fixture
 * (compiler/test/core/desc-corpus/e2e-v1-0.desc) with a watch of itemsByTag (Tag routed by its tag, Item whole),
 * drafted, generated and migrated by the built engine, its writes the generated tagItems called as its principal's read
 * role, and the hub's generated login `Web__hub` calling the installed watch_poll and watch_gc (Ddl.Objects.hubObjects):
 *
 * - a round answers, in its REPEATABLE READ snapshot S2, exactly the subscriptions whose routes a transaction committed
 *   between the previous snapshot and S2 appended, each with that transaction: a transaction in progress at the round
 *   is answered by the round after its commit, and no transaction is answered twice;
 * - watch_gc raises the floor to least(its snapshot's xmin, the window), never lowers it, and deletes only change rows
 *   below it: a transaction in progress at a collection keeps its rows, and the next round answers it;
 * - a round from a snapshot below the floor is told so (the subscription is Resynced);
 * - the hub's login reads no change row, no route value and no floor, and deletes nothing itself.
 *
 * Oracle: the transactions each call committed, by its tag; the floor's history.
 */

import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
import { decodeInput, encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import * as Pg from "pg"
import {
	begin,
	client,
	dropRoles,
	installed,
	projectOf,
	query,
	readRole,
	rowArraySql,
	rowParamSpec,
	stateOf,
	writeFunction
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind measured
 * @evidence the empty template of test/pg/cli/apply.test.ts, built under the same budget.
 * @scope one template build of an empty database on one member
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "watch-installed-hub",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** The e2e fixture's compile input with a watch of itemsByTag in its layer Web, as its canonical text. */
const watchedInput = (corpus: string): string => {
	const decoded = decodeInput(Str.trim(corpus))
	assert.ok(decoded.kind === "decoded", "the e2e fixture reads")
	const input: CompileInput = decoded.input
	const watched: CompileInput = {
		...input,
		description: {
			...input.description,
			schemas: Arr.map(input.description.schemas, (s) =>
				s.name !== "Web"
					? s
					: {
							...s,
							watches: [{ freshnessMillis: 1000, name: "itemsByTagWatch", query: "itemsByTag" }]
						}
			)
		}
	}
	const written = encodeInput(watched)
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

const internals = `"__grizzle__Web"`

/** A session as `user` (the hub's login), every cell its text, ended with the scope. */
const sessionAs = (member: PgMember, database: string, user: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const c = new Pg.Client({
				host: member.socket,
				port: member.port,
				user,
				database,
				types: { getTypeParser: () => (text: string) => text }
			})
			return c.connect().then(() => c)
		}),
		(c) => Effect.promise(() => c.end())
	)

/** The poll's subscriptions, by its scans in the watch's order: Tag by tag (ids and tags), then Item whole. */
interface Subscriptions {
	readonly tagIds: ReadonlyArray<string>
	readonly tags: ReadonlyArray<string>
	readonly itemIds: ReadonlyArray<string>
}

const arrayText = (xs: ReadonlyArray<string>): string => `{${Arr.join(xs, ",")}}`

/** One round: a REPEATABLE READ READ ONLY transaction calling watch_poll; its snapshot, floor answer and pairs. */
const round = (hub: Pg.Client, previous: string, subs: Subscriptions) =>
	Effect.gen(function* () {
		yield* query(hub, "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY")
		const [row] = yield* query(
			hub,
			`SELECT c__0::text, c__1::text, array_to_string(c__2, ','), array_to_string(c__3, ',') FROM ${internals}.watch_poll('${previous}'::pg_snapshot, '${arrayText(subs.tagIds)}', '${arrayText(subs.tags)}', '${arrayText(subs.itemIds)}')`
		)
		yield* query(hub, "COMMIT")
		const [s2, exceeded, matched, xids] = Str.split(row ?? "", "|")
		const ms = matched === undefined || matched === "" ? [] : Str.split(matched, ",")
		const xs = xids === undefined || xids === "" ? [] : Str.split(xids, ",")
		return {
			s2,
			exceeded: exceeded ?? "none",
			pairs: Arr.zipWith(ms, xs, (m, x) => `${m}@${x}`)
		}
	})

const subscriptions: Subscriptions = {
	tagIds: ["1", "2", "3", "6"],
	tags: ["a", "b", "c", "d"],
	itemIds: ["4"]
}

/** What `role` may do on `table`, on the table or any column of it: INSERT, SELECT, DELETE, UPDATE, each t or f. */
const privilegesSql = (role: string, table: string) => {
	const on = `'${internals}."${table}"'`
	const columnwise = (p: string) =>
		`pg_catalog.has_table_privilege('${role}', ${on}, '${p}') OR EXISTS (SELECT 1 FROM pg_catalog.pg_attribute a WHERE a.attrelid = ${on}::regclass AND a.attnum > 0 AND pg_catalog.has_column_privilege('${role}', a.attrelid, a.attnum, '${p}'))`
	return `SELECT ${columnwise("INSERT")}, ${columnwise("SELECT")}, pg_catalog.has_table_privilege('${role}', ${on}, 'DELETE'), ${columnwise("UPDATE")}`
}

const run = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const corpus = yield* fs.readFileString(
			`${checkoutRoot}/compiler/test/core/desc-corpus/e2e-v1-0.desc`
		)
		const { dir, descs } = yield* projectOf(checkoutRoot, [["Web", watchedInput(corpus)]])
		yield* installed(checkoutRoot, dir, descs, member, database)
		const admin = yield* client(member, database)
		const role = yield* readRole(admin, "Web")
		const writerRole = Str.replace("r__", "w__")(role)
		assert.deepEqual(
			yield* query(admin, privilegesSql(writerRole, "ch__Web__Tag")),
			["t|f|f|f"],
			"the writer role of Tag inserts its change table and reads none of it"
		)
		assert.deepEqual(
			yield* query(admin, privilegesSql(writerRole, "ch__Web__Item")),
			["f|f|f|f"],
			"the writer role holds nothing on Item's change table"
		)
		for (const table of ["ch__Web__Tag", "ch__Web__Item"]) {
			assert.deepEqual(
				yield* query(admin, privilegesSql("Web__internals", table)),
				["f|t|t|f"],
				`the internals role reads and deletes ${table}`
			)
			assert.deepEqual(
				yield* query(admin, privilegesSql(role, table)),
				["f|f|f|f"],
				`the read role holds nothing on ${table}`
			)
		}
		yield* query(
			admin,
			`INSERT INTO "Web"."Item" (id, title) VALUES ('i1', 'one'), ('i2', 'two'), ('i3', 'three'), ('i4', 'four')`
		)
		const write = yield* writeFunction(admin, "Web")
		const spec = yield* rowParamSpec(admin, write)
		/** A transaction of the read role tagging `item` with `tag`, left open: its id. */
		const tagging = (c: Pg.Client, item: string, tag: string) =>
			Effect.gen(function* () {
				yield* begin(c, role)
				yield* query(
					c,
					`SELECT ${write}(${rowArraySql(spec, [{ item: `'${item}'`, tag: `'${tag}'` }])})`
				)
				const [x] = yield* query(c, "SELECT pg_catalog.pg_current_xact_id()::text")
				return x ?? "none"
			})

		const hub = yield* sessionAs(member, database, "Web__hub")
		const [s1] = yield* query(hub, "SELECT pg_catalog.pg_current_snapshot()::text")
		const writer = yield* client(member, database)
		const held = yield* client(member, database)
		const xa = yield* tagging(writer, "i1", "a")
		yield* query(writer, "COMMIT")
		const xb = yield* tagging(writer, "i2", "b")
		yield* query(writer, "COMMIT")
		const xc = yield* tagging(held, "i3", "c")
		const r1 = yield* round(hub, s1 ?? "none", subscriptions)
		assertThat(r1.pairs, multisetOf([`1@${xa}`, `2@${xb}`]))
		assert.equal(r1.exceeded, "false", "no floor passed")
		yield* query(held, "COMMIT")
		const r2 = yield* round(hub, r1.s2, subscriptions)
		assertThat(r2.pairs, multisetOf([`3@${xc}`]))
		const r3 = yield* round(hub, r2.s2, subscriptions)
		assert.deepEqual(r3.pairs, [], "the next round reads no transaction twice")

		for (const forbidden of [
			`SELECT tag FROM ${internals}."ch__Web__Tag"`,
			`DELETE FROM ${internals}."ch__Web__Tag"`,
			`SELECT floor FROM ${internals}.watch_floor`,
			`UPDATE ${internals}.watch_floor SET floor = '0'`
		]) {
			assert.equal(yield* stateOf(hub, forbidden), "42501", `the hub may not: ${forbidden}`)
		}

		const floorOf = Effect.map(
			query(admin, `SELECT floor::text FROM ${internals}.watch_floor`),
			(rs) => rs[0] ?? "0"
		)
		const before = yield* floorOf
		const xd = yield* tagging(held, "i4", "d")
		yield* query(hub, `SELECT ${internals}.watch_gc('${String(BigInt(xd) + 1000n)}'::xid8)`)
		const after = yield* floorOf
		assert.ok(BigInt(after) >= BigInt(before), "the floor rises")
		assert.ok(BigInt(after) <= BigInt(xd), "never past a transaction in progress at the collection")
		const left = yield* query(admin, `SELECT tag FROM ${internals}."ch__Web__Tag" ORDER BY tag`)
		assert.ok(
			Arr.every(left, (tag) => tag !== "d"),
			"the in-progress transaction's row is not yet visible to anyone"
		)
		yield* query(held, "COMMIT")
		assert.deepEqual(
			yield* query(
				admin,
				`SELECT count(*) FROM ${internals}."ch__Web__Tag" WHERE tag = 'd' AND __xact = '${xd}'`
			),
			["1"],
			"the collection kept the row of a transaction in progress at it"
		)
		const r4 = yield* round(hub, r3.s2, subscriptions)
		assert.ok(
			r4.exceeded === "true" || Arr.join(r4.pairs, " ") === `6@${xd}`,
			`the next round answers it, or tells its subscriptions to resync: ${r4.exceeded} ${Arr.join(r4.pairs, " ")}`
		)
		yield* query(hub, `SELECT ${internals}.watch_gc('1'::xid8)`)
		assert.equal(yield* floorOf, after, "a lower window never lowers the floor")
		const r5 = yield* round(hub, s1 ?? "none", subscriptions)
		assert.equal(r5.exceeded, "true", "a round from below the floor is told so (Resynced)")
	})

/** The engine's installed hub detects exactly, collects only what every round has passed, and holds no other privilege. */
export const theInstalledHubDetectsExactlyAndCollectsOnlyThePast = property.exhaust(
	finite((source) =>
		source.draw(element(["itemsByTag watched, tagged in four transactions"] as const))
	),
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
						yield* Effect.scoped(run(checkoutRoot, clone.member, clone.name)).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, "Web"))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "the transactions each call committed, by its tag; the floor's history"
		},
		box: "the e2e fixture with a watch of itemsByTag, its generated hub",
		kept: [],
		kills: []
	}
)
