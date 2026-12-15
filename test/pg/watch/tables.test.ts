/**
 * A watched installation's change tables on stock PostgreSQL 19, installed by the command line from the checked schema
 * (Check.Installation's watches, Ddl.Objects.changeObjects): the e2e fixture (compiler/core/test/desc-corpus/e2e-v1-0.desc)
 * with a watch of itemsByTag, whose plan scans Tag by its tag parameter and Item whole, drafted, generated and migrated:
 *
 * - its two change tables stand in the internals schema, each its transaction then its route columns: `ch__Web__Tag`
 *   (__xact, tag) and `ch__Web__Item` (__xact), each keyed on every column;
 * - the writer role of a watched relation a program changes (Tag, which tagItems inserts) inserts every column of its
 *   change table and reads none, and holds nothing on the change table of a relation none of its programs changes
 *   (Item); the internals role, which owns the hub's functions, reads every column and deletes; the read role nothing;
 * - a transaction appending one route twice as the writer role, ON CONFLICT DO NOTHING with no arbiter named (the
 *   appends' form, Sql.Ast's ConflictSkip), holds it once: no SELECT needed, and the second append is no error.
 *
 * Oracle: the specification, Watch.Tables' header (keyed on the transaction and the route) and Ddl.Objects.changeObjects'
 * (its privileges).
 */

import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
import { decodeInput, encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import type * as Pg from "pg"
import { primaryKeyName } from "#scripts/codemod/physical-names.ts"
import {
	client,
	dropRoles,
	installed,
	projectOf,
	query,
	readRole,
	stateOf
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
	name: "watch-tables",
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

/** Each change table of the installation: its name and its columns, in order, each with its type. */
const changeTablesSql = `SELECT c.relname, string_agg(a.attname || ' ' || pg_catalog.format_type(a.atttypid, a.atttypmod), ', ' ORDER BY a.attnum)
	FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
	JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
	WHERE n.nspname = '__grizzle__Web' AND c.relkind = 'r' AND c.relname LIKE 'ch\\_\\_%'
	GROUP BY c.relname ORDER BY c.relname`

/** Each change table's primary key: its name and its definition. */
const keysSql = `SELECT k.conname, pg_catalog.pg_get_constraintdef(k.oid)
	FROM pg_catalog.pg_constraint k JOIN pg_catalog.pg_class c ON c.oid = k.conrelid
	JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
	WHERE n.nspname = '__grizzle__Web' AND c.relname LIKE 'ch\\_\\_%' AND k.contype = 'p' ORDER BY k.conname`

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
			`${checkoutRoot}/compiler/core/test/desc-corpus/e2e-v1-0.desc`
		)
		const { dir, descs } = yield* projectOf(checkoutRoot, [["Web", watchedInput(corpus)]])
		yield* installed(checkoutRoot, dir, descs, member, database)
		const admin = yield* client(member, database)

		assert.deepEqual(
			yield* query(admin, changeTablesSql),
			["ch__Web__Item|__xact xid8", `ch__Web__Tag|__xact xid8, tag ${yield* tagType(admin)}`],
			"each watched relation's change table: its transaction, then the columns the watch binds, at their types"
		)
		assert.deepEqual(
			yield* query(admin, keysSql),
			[
				`${primaryKeyName("ch__Web__Item")}|PRIMARY KEY (__xact)`,
				`${primaryKeyName("ch__Web__Tag")}|PRIMARY KEY (__xact, tag)`
			],
			"each keyed on its transaction and its route"
		)

		const reader = yield* readRole(admin, "Web")
		const writer = Str.replace("r__", "w__")(reader)
		assert.deepEqual(
			yield* query(admin, privilegesSql(writer, "ch__Web__Tag")),
			["t|f|f|f"],
			"the writer role of Tag (tagItems inserts it) inserts its change table and reads none of it"
		)
		assert.deepEqual(
			yield* query(admin, privilegesSql(writer, "ch__Web__Item")),
			["f|f|f|f"],
			"and holds nothing on Item's, as no program of it changes Item"
		)
		for (const table of ["ch__Web__Tag", "ch__Web__Item"]) {
			assert.deepEqual(
				yield* query(admin, privilegesSql("Web__internals", table)),
				["f|t|t|f"],
				`the internals role reads and deletes ${table}`
			)
			assert.deepEqual(
				yield* query(admin, privilegesSql(reader, table)),
				["f|f|f|f"],
				`the read role holds nothing on ${table}`
			)
		}

		const session = yield* client(member, database)
		yield* query(session, "BEGIN")
		yield* query(session, `SET LOCAL ROLE "${writer}"`)
		const append = `INSERT INTO ${internals}."ch__Web__Tag" AS l (__xact, tag) SELECT pg_catalog.pg_current_xact_id(), 'a' ON CONFLICT DO NOTHING`
		assert.equal(yield* stateOf(session, append), "ok", "the writer appends a route")
		assert.equal(yield* stateOf(session, append), "ok", "and appends it again as nothing")
		yield* query(session, "COMMIT")
		assert.deepEqual(
			yield* query(admin, `SELECT tag FROM ${internals}."ch__Web__Tag"`),
			["a"],
			"a transaction holds a route once"
		)
		yield* query(session, "BEGIN")
		yield* query(session, `SET LOCAL ROLE "${writer}"`)
		assert.equal(
			yield* stateOf(session, `SELECT count(*) FROM ${internals}."ch__Web__Tag"`),
			"42501",
			"the writer reads no change row"
		)
		yield* query(session, "ROLLBACK")
	})

/** Tag.tag's type as format_type prints it: the change table copies it. */
const tagType = (admin: Pg.Client) =>
	Effect.map(
		query(
			admin,
			`SELECT pg_catalog.format_type(a.atttypid, a.atttypmod) FROM pg_catalog.pg_attribute a WHERE a.attrelid = '"Web"."Tag"'::regclass AND a.attname = 'tag'`
		),
		(types) => types[0] ?? assert.fail("Tag has a tag")
	)

/** A watched installation's change tables installed on a fresh database of stock PostgreSQL 19 by the built engine. */
export const aWatchedRelationsChangeTableIsInstalled = property.exhaust(
	finite((source) => source.draw(element(["itemsByTag watched"] as const))),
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
						yield* dropRoles(clone.member, clone.name, "Web")
<<<<<<< 537d4cc755565a5df2e40be62878332ab78a4c3c
						yield* Effect.scoped(run(checkoutRoot, clone.member, clone.name)).pipe(
=======
						yield* run(checkoutRoot, clone.member, clone.name).pipe(
>>>>>>> 58730ba2ab61ee1553d9feacaf814429e94ea39c
							Effect.ensuring(dropRoles(clone.member, clone.name, "Web"))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "Watch.Tables' header and Ddl.Objects.changeObjects"
		},
		box: "the e2e fixture with a watch of itemsByTag",
		kept: [],
		kills: []
	}
)
