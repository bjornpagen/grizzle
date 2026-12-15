/**
 * A watched write appends its changes in its own statement, on stock PostgreSQL 19: the e2e fixture
 * (compiler/core/test/desc-corpus/e2e-v1-0.desc) with a watch of itemsByTag (Tag routed by its tag, Item whole), drafted,
 * generated and migrated by the built engine, its write program tagItems (an insert of Tag) called as its principal's
 * read role, as the runtime calls it, planned with no advice and under pg_plan_advice (the write's advice moved under
 * the CTE it becomes):
 *
 * - a transaction's calls append each tag they insert once, under the transaction's own id, however many of its calls
 *   insert it: (i1, a), (i2, a), (i1, b), (i2, b) over three calls append (x, a) and (x, b);
 * - a second transaction's insert appends under its own id; a rolled-back one appends nothing;
 * - nothing appends to Item's change table: no call changes Item.
 *
 * Oracle: the specification, Watch.Append's header: one change row per distinct route tuple a transaction's writes
 * changed, under that transaction, committed with the data or not at all.
 */

import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
import { decodeInput, encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import {
	begin,
	client,
	dropRoles,
	installed,
	projectOf,
	query,
	readRole,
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
	name: "watch-writes",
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

/** How the installation plans: as the planner advises (pg_plan_advice on, its sessions preloading it), or with no advice. */
const advices = ["off", "on"] as const

const run = (
	checkoutRoot: string,
	member: PgMember,
	database: string,
	advice: (typeof advices)[number]
) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const corpus = yield* fs.readFileString(
			`${checkoutRoot}/compiler/core/test/desc-corpus/e2e-v1-0.desc`
		)
		const { dir, descs } = yield* projectOf(checkoutRoot, [["Web", watchedInput(corpus)]])
		if (advice === "on") {
			const config = `${dir}/grizzle.config.ts`
			const text = yield* fs.readFileString(config)
			yield* fs.writeFileString(config, Str.replace('planAdvice: "off"', 'planAdvice: "on"')(text))
			const setup = yield* client(member, database)
			yield* query(
				setup,
				`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
			)
		}
		yield* installed(checkoutRoot, dir, descs, member, database)
		const admin = yield* client(member, database)
		yield* query(admin, `INSERT INTO "Web"."Item" (id, title) VALUES ('i1', 'one'), ('i2', 'two')`)
		const write = yield* writeFunction(admin, "Web")
		const role = yield* readRole(admin, "Web")
		const call = (items: string, tags: string) =>
			`SELECT ${write}(ARRAY[${items}]::"Web"."ItemId"[], ARRAY[${tags}]::text[])`
		const changes = `SELECT __xact::text, tag FROM ${internals}."ch__Web__Tag" ORDER BY __xact, tag`

		const first = yield* client(member, database)
		yield* begin(first, role)
		const [x1] = yield* query(first, "SELECT pg_catalog.pg_current_xact_id()::text")
		yield* query(first, call("'i1', 'i2'", "'a', 'a'"))
		yield* query(first, call("'i1'", "'b'"))
		yield* query(first, call("'i2'", "'b'"))
		yield* query(first, "COMMIT")
		assert.deepEqual(
			yield* query(admin, changes),
			[`${x1 ?? ""}|a`, `${x1 ?? ""}|b`],
			"a transaction appends each tag it inserts once, under its own id, however many of its calls insert it"
		)

		const second = yield* client(member, database)
		yield* begin(second, role)
		const [x2] = yield* query(second, "SELECT pg_catalog.pg_current_xact_id()::text")
		yield* query(second, call("'i1'", "'c'"))
		yield* query(second, "COMMIT")
		const third = yield* client(member, database)
		yield* begin(third, role)
		yield* query(third, call("'i2'", "'d'"))
		yield* query(third, "ROLLBACK")
		assert.deepEqual(
			yield* query(admin, changes),
			[`${x1 ?? ""}|a`, `${x1 ?? ""}|b`, `${x2 ?? ""}|c`],
			"another transaction appends under its own id; a rolled-back one appends nothing"
		)
		assert.deepEqual(
			yield* query(admin, `SELECT count(*) FROM ${internals}."ch__Web__Item"`),
			["0"],
			"no call changes Item, so none appends to its change table"
		)
	})

/** A watched write's appends on a fresh database of stock PostgreSQL 19, through the built engine. */
export const aWatchedWriteAppendsItsChangesOnce = property.exhaust(
	finite((source) => source.draw(element(advices))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(advice) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, "Web")
<<<<<<< 537d4cc755565a5df2e40be62878332ab78a4c3c
						yield* Effect.scoped(run(checkoutRoot, clone.member, clone.name, advice)).pipe(
=======
						yield* run(checkoutRoot, clone.member, clone.name, advice).pipe(
>>>>>>> 58730ba2ab61ee1553d9feacaf814429e94ea39c
							Effect.ensuring(dropRoles(clone.member, clone.name, "Web"))
						)
					})
				),
		oracle: { kind: "specification", name: "Watch.Append's header" },
		box: "the e2e fixture with a watch of itemsByTag, planned with and without advice, tagItems called three times in one transaction, once in another, once rolled back",
		kept: [],
		kills: []
	}
)
