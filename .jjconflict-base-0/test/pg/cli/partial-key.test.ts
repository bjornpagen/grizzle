/**
 * A v1 partial unique key on stock PostgreSQL 19, end to end: QTI's ChoiceRename shape as the importer carries v1's
 * (packages/oracle/src/import desc.ts filteredKey), a key over (kind, old) under `forward`, imported as a derived
 * relation reading Rename under the selection, projecting the key's attributes and Rename's own key, with the partial
 * key declared on it; drafted, generated and migrated by the command line with the engine the Idris gate built, and
 * its write program called as its principal's read role:
 *
 * - a second row agreeing with a stored one on (kind, old), both forward, is refused, whether it arrives in the same
 *   call or a later one, and nothing of the refused call is stored;
 * - rows agreeing on (kind, old) of which no two are forward are each stored.
 *
 * Oracle: the specification, v1's partial key (a key side's selection: unique among the rows the selection holds) and
 * N-DERIVED2's 3fc7291d (a derived key its body does not prove is checked at commit by a keyed probe of the arrivals).
 */

import { importRoots } from "@bjornpagen/grizzle-oracle/import"
import { parseJson } from "@bjornpagen/grizzle-oracle/json"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import * as Pg from "pg"
import { dropRoles, grizzleDescribed } from "#test/pg/cli/cli.fixtures.ts"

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
	name: "partial-key",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** v1's Rename, keyed by id, its (kind, old) unique among its forward rows, with one change set inserting the caller's rows. */
const renameDump = (): string => {
	const int8 = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
	const bool = `{"type":{"kind":"pg","type":"bool"},"writing":{"kind":"caller"}}`
	const partial = `{"kind":"key","side":{"relation":"Rename","terms":[{"kind":"field","field":"kind"},{"kind":"field","field":"old"}],"selection":{"conjuncts":[{"kind":"compare","op":"eq","left":{"kind":"field","field":"forward"},"right":{"kind":"literal","value":true}}]}}}`
	const program = `{"kind":"changeSet","changeSet":{"strata":[{"members":[{"op":"insert","relation":"Rename","member":{"kind":"array","slot":"s"}}]}],"reads":[],"bindings":[],"boundRows":{}}}`
	return `{"roots":["Renames"],"layers":[{"name":"Renames","bases":[],"statements":[${partial}],"relations":[{"kind":"relation","name":"Rename","fields":{"id":${int8},"kind":${int8},"forward":${bool},"old":${int8}},"primaryKey":["id"]}]}],"logins":[{"name":"app","login":{"name":"app","roles":[{"name":"user","relations":[{"kind":"whole","name":"Rename"}],"insert":["Rename"],"write":[],"contexts":[],"scope":[]}],"connections":{"kind":"sessions","count":4},"sla":{"millis":500}},"workloads":[{"over":"user","desc":{"schema":"Renames","programs":{"rename":${program}}}}]}]}`
}

/** Rename's compile input, as the importer carries it, as its canonical text. */
const renameInput = (): string => {
	const [imported] = importRoots(
		defined(Option.getOrUndefined(parseJson(renameDump())), "the dump is JSON")
	)
	const only = defined(imported, "one root")
	assert.deepEqual(
		Arr.map(only.gaps, (g) => g.construct),
		[],
		"Rename imports whole"
	)
	const written = encodeInput(only.input)
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** A client of the database as the cluster's superuser, every cell its text, ended with the scope. */
const client = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const c = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database,
				types: { getTypeParser: () => (text: string) => text }
			})
			return c.connect().then(() => c)
		}),
		(c) => Effect.promise(() => c.end())
	)

/** A statement's rows, each its cells joined by `|`. */
const query = (c: Pg.Client, sql: string) =>
	Effect.map(
		Effect.promise(() => c.query({ text: sql, rowMode: "array" })),
		(r) => Arr.map(r.rows, (row: ReadonlyArray<unknown>) => Arr.join(Arr.map(row, String), "|"))
	)

/** A statement's SQLSTATE: the code it fails with, or "ok". */
const stateOf = (c: Pg.Client, sql: string) =>
	Effect.promise(() =>
		c.query(sql).then(
			() => "ok",
			(e: unknown) =>
				typeof e === "object" && e !== null && "code" in e ? String(e.code) : "unknown"
		)
	)

/**
 * The one write program of the installation: its function's schema-qualified name and its argument list, one array per
 * attribute in name order (forward, id, kind, old).
 */
const writeFunction = (c: Pg.Client) =>
	Effect.map(
		query(
			c,
			`SELECT format('%I.%I', n.nspname, p.proname), pg_catalog.pg_get_function_identity_arguments(p.oid) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__Renames' AND p.proname LIKE 'w\\_\\_%'`
		),
		(rows) => defined(Arr.head(rows).pipe(Option.getOrUndefined), "Renames' write program")
	)

/** The read role of the installation's one principal. */
const readRole = (c: Pg.Client) =>
	Effect.map(
		query(c, `SELECT rolname FROM pg_catalog.pg_roles WHERE rolname LIKE 'r\\_\\_Renames\\_\\_%'`),
		(names) => defined(Arr.head(names).pipe(Option.getOrUndefined), "Renames' read role")
	)

/** The installation drafted, generated and migrated in a fresh directory of the scope, each run asserted. */
const installed = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-partial-key-" })
		yield* fs.writeFileString(`${dir}/Renames.desc`, renameInput())
		yield* fs.writeFileString(
			`${dir}/grizzle.config.ts`,
			`export default { modules: ["Renames.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] }\n`
		)
		yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
		yield* Effect.forEach(
			[
				["migrate", "new", "grizzle.config.ts", "init"],
				["generate", "grizzle.config.ts"],
				["migrate", "grizzle.config.ts", "--lock-wait", "2"]
			],
			(argv) =>
				Effect.map(
					grizzleDescribed(checkoutRoot, dir, [`${dir}/Renames.desc`], argv, member, database),
					(ran) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
						assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						assert.equal(
							ran.status,
							0,
							`grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`
						)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				)
		)
	})

/** Rows of Rename by (id, kind, forward, old). */
type Row = readonly [number, number, boolean, number]

/** What each case writes, call by call, and the ids Rename holds after. */
const cases = {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	"a forward duplicate in one call": { calls: [[[1, 7, true, 3], [2, 7, true, 3]]], ids: [], refused: [true] },
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"a forward duplicate in one call": {
		calls: [
			[
				[1, 7, true, 3],
				[2, 7, true, 3]
			]
		],
		ids: [],
		refused: [true]
	},
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"a forward duplicate in a later call": {
		calls: [[[1, 7, true, 3]], [[2, 7, true, 3]]],
		ids: ["1"],
		refused: [false, true]
	},
	"duplicates of which one is forward": {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		calls: [[[1, 7, true, 3], [2, 7, false, 3], [3, 7, false, 3]]],
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		calls: [
			[
				[1, 7, true, 3],
				[2, 7, false, 3],
				[3, 7, false, 3]
			]
		],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		ids: ["1", "2", "3"],
		refused: [false]
	}
} as const satisfies Record<
	string,
	{
		readonly calls: ReadonlyArray<ReadonlyArray<Row>>
		readonly ids: ReadonlyArray<string>
		readonly refused: ReadonlyArray<boolean>
	}
>
const caseNames = [
	"a forward duplicate in one call",
	"a forward duplicate in a later call",
	"duplicates of which one is forward"
] as const satisfies ReadonlyArray<keyof typeof cases>

/** A partial key imported from v1, drafted, migrated and written on a fresh database of stock PostgreSQL 19. */
export const aPartialKeyRefusesADuplicateUnderItsSelection = property.exhaust(
	finite((source) => source.draw(element(caseNames))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(which) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, "Renames")
						yield* Effect.gen(function* () {
							yield* installed(checkoutRoot, clone.member, clone.name)
							const admin = yield* client(clone.member, clone.name)
							const found = yield* writeFunction(admin)
							const [write] = Str.split(found, "|")
							const role = yield* readRole(admin)
							const states = yield* Effect.forEach(cases[which].calls, (rows) =>
								Effect.gen(function* () {
									const c = yield* client(clone.member, clone.name)
									yield* query(c, "BEGIN")
									yield* query(c, `SET LOCAL ROLE "${role}"`)
									yield* query(c, "SELECT set_config('grizzle_r.claims', '{}', true)")
									const column = (i: 0 | 1 | 2 | 3, type: string) =>
										`ARRAY[${Arr.join(
											Arr.map(rows, (r) => String(r[i])),
											", "
										)}]::${type}[]`
									const state = yield* stateOf(
										c,
										`SELECT ${write}(${column(2, "bool")}, ${column(0, "int8")}, ${column(1, "int8")}, ${column(3, "int8")})`
									)
									yield* stateOf(c, state === "ok" ? "COMMIT" : "ROLLBACK")
									return state
								})
							)
							const refused: ReadonlyArray<boolean> = Arr.map(states, (s) => s !== "ok")
							assert.deepEqual(
								refused,
								Arr.fromIterable<boolean>(cases[which].refused),
								`each call refused or stored (${Arr.join(states, ", ")})`
							)
							const stored = yield* query(admin, `SELECT id FROM "Renames"."Rename" ORDER BY id`)
							assert.deepEqual(
								stored,
								Arr.fromIterable<string>(cases[which].ids),
								"Rename holds the stored calls' rows alone"
							)
						}).pipe(Effect.ensuring(dropRoles(clone.member, clone.name, "Renames")))
					})
				),
		oracle: {
			kind: "specification",
			name: "v1's partial key (unique among the rows its selection holds) and N-DERIVED2's KeyedByProbe (3fc7291d)"
		},
		box: "a forward duplicate in one call and in a later one, and duplicates of which one is forward",
		kept: [],
		kills: []
	}
)
