/**
 * Live PostgreSQL 19 verification that an enumeration may lose a value while a populated table holds its domain
 * (`Grizzle.Migrate.Draft.planDomainChange`, `Ddl.Alter.AlterDomainAddValidated`): under `--contract` the narrowed
 * CHECK is added validated, in the migration's first transaction, and PostgreSQL itself decides over the stored rows.
 *
 * 1. v1 installs `EnumCut.Embed(id, kind: ItemKind)` with `ItemKind` = term, person, rule (codes 0, 1, 2), and four
 *    rows are stored, one of them holding `person`.
 * 2. v2 declares `ItemKind` = term, rule: `person`'s code 1 is retired and `rule` keeps code 2. Drafting without
 *    `--contract` refuses `GZ0090`. Drafting with `--contract` drafts `ALTER DOMAIN ... DROP CONSTRAINT` and `ALTER
 *    DOMAIN ... ADD CONSTRAINT ... CHECK (VALUE = ANY (ARRAY[0, 2]::int2[]))` with no `NOT VALID`, no `VALIDATE
 *    CONSTRAINT` and no empty-table guard.
 * 3. The refusal: applied while a row holds code 1, `grizzle migrate` fails on PostgreSQL's check violation (23514),
 *    said with the statement's file and the column and table that hold the row, and nothing moved: one generation,
 *    the domain admitting 0, 1 and 2, the four rows.
 * 4. The success: with that row deleted, the same folder applies: two generations, the CHECK validated and admitting
 *    0 and 2 alone, a write of code 1 refused, the three rows where they were (same `oid`, same `relfilenode`).
 *
 * Bound, stated before it was measured: the validated `ALTER DOMAIN ... ADD CONSTRAINT` takes SHARE on each table
 * holding the domain, held to its transaction's COMMIT (writers of the table wait, readers do not), and reads each of
 * those tables' rows once (`Migrate.Axioms` `AddDomainCheck Validated`: `TablesUsingDomain`, `Share`, `ScanRows`).
 * The measurement is an event trigger that records, at the end of each DDL command of the migrating backend, the lock
 * modes it holds on `Embed` and its transaction's sequential scans and tuples read of `Embed`: at the end of the last
 * `ALTER DOMAIN`, exactly `ShareLock`, one scan, three tuples (the three live rows). The probe's schema starts with
 * pg_ (allow_system_table_mods), which the owner fence skips.
 *
 * Oracle: PostgreSQL 19 `pg_input_is_valid`, `pg_constraint`, `pg_class`, `pg_locks`, `pg_stat_get_xact_*`,
 * `__grizzle__EnumCut.generation`, and a generated read.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Order, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the enumeration narrowing migration test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "migrate-domain-narrow",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "EnumCut"
const internals = `"__grizzle__${root}"`

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["enum-cut.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const schemaText = (hasPerson: boolean): string => `import * as g from "@bjornpagen/grizzle/schema"

export const ItemKind = g.enumeration("ItemKind", ["term"${hasPerson ? ', "person"' : ""}, "rule"])
export const Embed = g.relation("Embed", { id: g.int8, kind: ItemKind.one }, (e) => [e.id])

export const EnumCut = g.schema("EnumCut", [Embed], [])

export const allEmbeds = g
	.query("allEmbeds", EnumCut)
	.scans(Embed)
	.rule((r) => {
		const { e } = r.vars({ e: Embed })
		return r.atom(Embed, { id: e.id, kind: e.kind }).project({ id: e.id, kind: e.kind })
	})

export const app = g.principal(
	"app",
	EnumCut,
	[],
	[allEmbeds],
	[],
	[],
	[],
	[g.policy(Embed, g.allTuples)],
	[],
	[]
)

export const enumcut_app = g.loginRole("enumcut_app", EnumCut, [app], 4, 10_000)
`

const clientScript = (checkoutRoot: string, dir: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as T from "${dir}/enum-cut.schema.g.js"

const who = G.principal(T.enumcut_app.roles.app, {})
const layer = G.NodeDb.layer({
	login: T.enumcut_app,
	deploymentId: "enum-cut-test",
	reach: {
		tag: "Socket",
		directory: process.env.PGHOST,
		port: Number(process.env.PGPORT),
		database: process.env.PGDATABASE
	},
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const r = await Effect.runPromise(
	Effect.result(G.read(T.allEmbeds, {}, who)).pipe(
		G.Deadline.within("20 seconds"),
		Effect.provide(layer)
	)
)
if (r._tag === "Success") {
	console.log(
		JSON.stringify({ ok: true, value: r.success }, (_, v) => (typeof v === "bigint" ? v.toString() : v))
	)
} else {
	console.log(JSON.stringify({ ok: false, tag: r.failure._tag }))
}
`

/**
 * The probe, statement by statement: an event trigger recording, at the end of every DDL command, the command's tag,
 * the lock modes the backend holds on `Embed`, and its transaction's sequential scans and tuples read of `Embed`.
 */
const probe: ReadonlyArray<string> = [
	"DO $$ BEGIN PERFORM set_config('allow_system_table_mods', 'on', true); CREATE SCHEMA pg_probe; END $$",
	"CREATE TABLE pg_probe.held (at int8 GENERATED ALWAYS AS IDENTITY, tag text NOT NULL, modes text NOT NULL, scans int8 NOT NULL, tuples int8 NOT NULL)",
	`CREATE FUNCTION pg_probe.snap() RETURNS event_trigger LANGUAGE plpgsql AS $$
DECLARE holder oid := '"${root}"."Embed"'::regclass::oid;
BEGIN
  INSERT INTO pg_probe.held (tag, modes, scans, tuples)
    SELECT tg_tag,
      coalesce((SELECT string_agg(DISTINCT l.mode, ',' ORDER BY l.mode) FROM pg_locks l
        WHERE l.pid = pg_backend_pid() AND l.locktype = 'relation' AND l.relation = holder AND l.granted), ''),
      pg_stat_get_xact_numscans(holder), pg_stat_get_xact_tuples_returned(holder);
END $$`,
	"CREATE EVENT TRIGGER grizzle_probe ON ddl_command_end EXECUTE FUNCTION pg_probe.snap()"
]

/** The probe's objects dropped, so the database's next use finds none. */
const probeDropped: ReadonlyArray<string> = [
	"DROP EVENT TRIGGER grizzle_probe",
	"DO $$ BEGIN PERFORM set_config('allow_system_table_mods', 'on', true); DROP SCHEMA pg_probe CASCADE; END $$"
]

const scenarioKinds = ["populated-enumeration-loses-a-value"] as const
type ScenarioKind = (typeof scenarioKinds)[number]

const scenarioBox = finite<ScenarioKind>((source) => source.draw(element(scenarioKinds)))

export const narrowsEnumerationOverPopulatedTableValidated = property.exhaust(scenarioBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...scenarioKinds] satisfies ReadonlyArray<Reached<ScenarioKind>>,
	check:
		({ db, checkout }, c: Case<ScenarioKind>) =>
		(scenario) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(scenario)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-enum-cut-" })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)

					const q = (sql: string) => rows(member, database, sql)
					const runRaw = (argv: ReadonlyArray<string>) =>
						grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
					const ok = (argv: ReadonlyArray<string>) =>
						Effect.map(runRaw(argv), (r) => {
							assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "\n")}`)
							return r
						})
					const tableFile = () =>
						q(
							`SELECT c.oid::text || '|' || c.relfilenode::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${root}' AND c.relname = 'Embed'`
						)
					/** The codes of 0..3 the domain admits, read by PostgreSQL's own input check, beside whether each of its CHECKs is validated. */
					const domainChecks = () =>
						q(
							`SELECT (SELECT pg_catalog.string_agg(c::text, ',' ORDER BY c) FROM pg_catalog.generate_series(0, 3) AS c WHERE pg_catalog.pg_input_is_valid(c::text, '"${root}"."ItemKind"')) || '|' || (SELECT pg_catalog.string_agg(k.convalidated::text, ',') FROM pg_catalog.pg_constraint k JOIN pg_catalog.pg_type t ON t.oid = k.contypid JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${root}' AND t.typname = 'ItemKind' AND k.contype = 'c')`
						)
					const stored = () => q(`SELECT id || '|' || kind FROM "${root}"."Embed" ORDER BY id`)
					const generations = () => q(`SELECT count(*) FROM ${internals}.generation`)

					yield* fs.writeFileString(`${dir}/enum-cut.schema.ts`, schemaText(true))
					yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					yield* q(`INSERT INTO "${root}"."Embed" (id, kind) VALUES (1, 0), (2, 2), (3, 0), (4, 1)`)
					const fileBefore = yield* tableFile()
					const checksBefore = yield* domainChecks()
					assert.deepEqual(checksBefore, ["0,1,2|true"], "v1's domain admits codes 0, 1 and 2")

					yield* fs.writeFileString(`${dir}/enum-cut.schema.ts`, schemaText(false))
					const open = yield* runRaw(["migrate", "new", "grizzle.config.ts", "v2_open"])
					assert.ok(
						open.status === 1 && Arr.some(open.lines, Str.includes("GZ0090")),
						`an enumeration losing a value without --contract refuses GZ0090: ${Arr.join(open.lines, "\n")}`
					)

					yield* ok(["migrate", "new", "grizzle.config.ts", "v2_cut_person", "--contract"])
					const folder = `${dir}/migrations/${root}/2_v2_cut_person`
					const names = Arr.sort(
						Arr.filter(yield* fs.readDirectory(folder), Str.endsWith(".sql")),
						Order.String
					)
					const sql = Arr.join(
						yield* Effect.forEach(names, (name) => fs.readFileString(`${folder}/${name}`)),
						"\n"
					)
					const dropAt = Str.indexOf(`ALTER DOMAIN "${root}"."ItemKind" DROP CONSTRAINT`)(sql)
					const addAt = Str.indexOf(`ALTER DOMAIN "${root}"."ItemKind" ADD CONSTRAINT`)(sql)
					assert.ok(
						dropAt._tag === "Some" &&
							addAt._tag === "Some" &&
							dropAt.value < addAt.value &&
							Str.includes("CHECK (VALUE = ANY (ARRAY[0, 2]::int2[]));")(sql) &&
							!Str.includes("NOT VALID")(sql) &&
							!Str.includes("VALIDATE CONSTRAINT")(sql) &&
							!Str.includes("empty-table")(sql),
						`drafts DROP CONSTRAINT, then the narrowed CHECK added validated, with no guard:\n${sql}`
					)
					yield* ok(["generate", "grizzle.config.ts"])

					const refused = yield* runRaw(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					assert.ok(
						refused.status !== 0 &&
							Arr.some(
								refused.lines,
								(line) =>
									Str.includes("23514")(line) &&
									Str.includes("2_v2_cut_person/")(line) &&
									Str.includes('column "kind" of table "Embed"')(line)
							),
						`a stored row holding the retired code refuses the migration with PostgreSQL's 23514, naming the statement's file, the column and the table: ${Arr.join(refused.lines, "\n")}`
					)
					assert.deepEqual(
						yield* generations(),
						["1"],
						"the refused migration committed no generation"
					)
					assert.deepEqual(
						yield* domainChecks(),
						checksBefore,
						"the refused migration left the CHECK as it was"
					)
					assert.deepEqual(
						yield* stored(),
						["1|0", "2|2", "3|0", "4|1"],
						"the refused migration left the rows as they were"
					)

					yield* q(`DELETE FROM "${root}"."Embed" WHERE kind = 1`)
					yield* Effect.forEach(probe, (statement) => q(statement), { discard: true })
					const measured = yield* Effect.gen(function* () {
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						return yield* q(
							"SELECT modes || '|' || scans || '|' || tuples FROM pg_probe.held WHERE tag = 'ALTER DOMAIN' ORDER BY at DESC LIMIT 1"
						)
					}).pipe(
						Effect.ensuring(
							Effect.ignore(
								Effect.forEach(probeDropped, (statement) => q(statement), { discard: true })
							)
						)
					)
					assert.deepEqual(
						measured,
						["ShareLock|1|3"],
						"the validated ADD CONSTRAINT holds SHARE on the holder and reads its three rows once"
					)
					assert.deepEqual(yield* generations(), ["2"], "the narrowing committed as generation 2")
					assert.deepEqual(
						yield* domainChecks(),
						["0,2|true"],
						"the domain's CHECK is validated and admits codes 0 and 2 alone"
					)
					assert.deepEqual(yield* stored(), ["1|0", "2|2", "3|0"], "the rows are where they were")
					assert.deepEqual(
						yield* tableFile(),
						fileBefore,
						"the table keeps its oid and its relfilenode: no row was rewritten"
					)
					assert.deepEqual(
						yield* q(
							`DO $$ BEGIN INSERT INTO "${root}"."Embed" (id, kind) VALUES (9, 1); RAISE EXCEPTION 'the retired code was admitted'; EXCEPTION WHEN check_violation THEN NULL; END $$`
						),
						[],
						"a write of the retired code is refused by the domain"
					)

					const ran = yield* node(
						dir,
						clientScript(checkoutRoot, dir),
						[],
						member,
						database,
						asSuperuser
					)
					const read = Arr.join(ran.lines, "\n")
					assert.ok(
						ran.status === 0 &&
							Str.includes('"ok":true')(read) &&
							Str.includes('"term"')(read) &&
							Str.includes('"rule"')(read),
						`the generated read returns the rows by their labels: ${read}`
					)
				})
			),
	oracle: {
		kind: "specification",
		name: "PG19 validated ALTER DOMAIN ADD CONSTRAINT narrowing an enumeration over a populated table under --contract"
	},
	box: "(scenario: populated-enumeration-loses-a-value)",
	kept: [],
	kills: []
})
