/**
 * Live PostgreSQL 19 verification of `grizzle migrate --root <key>` over multi-installation configurations:
 *
 * 1. `separate-installers`: `MigRootA` and `MigRootB` in one `managedAdministrator` configuration, administered by
 *    separate login roles `inst_a` and `inst_b`:
 *    - `inst_a` installs `MigRootA` alone via `--root MigRootA`, leaving `MigRootB` absent from PostgreSQL;
 *    - after drafting a second folder for both roots, `grizzle migrate` WITHOUT `--root` as `inst_b` fails on
 *      `MigRootA` (`GZ0927`, `NoAdminOption`), leaving `MigRootB` absent and `MigRootA` at generation 1;
 *    - `grizzle migrate --root MigRootB` as `inst_b` succeeds, checks ONLY `MigRootB`'s rights, applies ONLY
 *      `MigRootB`'s folders (`1_init`, `2_expand`), and leaves `MigRootA` completely untouched at generation 1;
 *    - while another session holds `MigRootA`'s history lock (`LOCK TABLE "__grizzle__MigRootA".migration_history`),
 *      `grizzle migrate --root MigRootB --report` as `inst_b` succeeds immediately without touching `MigRootA`'s lock;
 *    - `--root NoSuchRoot` refuses cleanly (`GZ0903`, exit 2) without touching either installation;
 *    - `inst_a` then advances `MigRootA` via `--root MigRootA`, leaving `MigRootB` untouched.
 * 2. `publisher-reader-bundle`: `MigRootPub` (bundle position 0) publishes `items` and `MigRootSub` (bundle position 1)
 *    imports `items` (`g.sameBundle`) in the same configuration:
 *    - `--root MigRootPub` installs ONLY the publisher;
 *    - `--root MigRootSub` installs ONLY the reader (succeeding at bundle position 1 with the publisher already
 *      migrated in PostgreSQL) and `r__MigRootSub__analyst` reads populated rows through its barrier view;
 *    - no-flag `grizzle migrate` thereafter sees both already applied in publisher-before-reader order.
 *
 * Oracle: the specification in `packages/cli/src/command.ts`, `packages/cli/src/installations.ts`, and
 * `packages/cli/src/apply.ts`, verified against live PostgreSQL 19 `pg_catalog` and history tables.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import * as Pg from "pg"
import { asSuperuser, dropRoles, grizzle, type Runner, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the migrate-root test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "migrate-root",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const scenarios = ["separate-installers", "publisher-reader-bundle"] as const
type Scenario = (typeof scenarios)[number]

const independentConfig = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["migroota.schema.ts", "migrootb.schema.ts"],
	planAdvice: "off",
	installer: "managedAdministrator",
	retirements: []
} satisfies gConfig.Config
`

const independentSchema = (
	root: string,
	table: string,
	slaMillis: number
): string => `import * as g from "@bjornpagen/grizzle/schema"

export const ${table} = g.relation("${table}", { id: g.int4 }, (i) => [i.id])
export const ${root} = g.schema("${root}", [${table}], [])
export const reader = g.principal("reader", ${root}, [], [], [], [], [], [], [], [])
export const app = g.loginRole("app", ${root}, [reader], 4, ${String(slaMillis)})
`

const bundleConfig = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["migrootsub.schema.ts", "migrootpub.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const pubSchema = `import * as g from "@bjornpagen/grizzle/schema"

export const Item = g.relation("Item", { id: g.int4, title: g.int4 }, (i) => [i.id])
export const items = g.publish("items", Item, (i) => [i.id, i.title])
export const MigRootPub = g.schema("MigRootPub", [Item], [items])
export const editor = g.principal("editor", MigRootPub, [], [], [], [], [], [], [], [])
export const editor_app = g.loginRole("editor_app", MigRootPub, [editor], 4, 10_000)
`

const subSchema = `import * as g from "@bjornpagen/grizzle/schema"
import { items } from "./migrootpub.schema.ts"

export const Zone = g.import("Zone", { publication: items, definition: g.sameBundle }, (p) => [p.id], (z) => [z.id])
export const MigRootSubContent = g.schema("MigRootSubContent", [Zone], [])
export const MigRootSub = g.layer("MigRootSub", [MigRootSubContent], [], [])
export const zones = g
	.query("zones", MigRootSub)
	.scans(Zone)
	.rule((r) => {
		const { z } = r.vars({ z: Zone })
		return r.atom(Zone, { id: z.id }).project({ id: z.id })
	})
export const analyst = g.principal("analyst", MigRootSub, [], [zones], [], [], [], [], [], [])
export const analyst_app = g.loginRole("analyst_app", MigRootSub, [analyst], 4, 10_000)
export const itemsGrant = g.grant(items, [analyst])
`

const session = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database
			})
			return client.connect().then(() => client)
		}),
		(client) => Effect.promise(() => client.end())
	)

const runSeparateInstallers = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-migroot-sep-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, independentConfig)
			yield* fs.writeFileString(
				`${dir}/migroota.schema.ts`,
				independentSchema("MigRootA", "ItemA", 10_000)
			)
			yield* fs.writeFileString(
				`${dir}/migrootb.schema.ts`,
				independentSchema("MigRootB", "ItemB", 10_000)
			)

			const instA = `${database}__inst_a`
			const instB = `${database}__inst_b`
			const runnerA: Runner = { kind: "installer", role: instA, password: "pw_a" }
			const runnerB: Runner = { kind: "installer", role: instB, password: "pw_b" }
			const run = (argv: ReadonlyArray<string>, who: Runner) =>
				grizzle(checkoutRoot, dir, argv, member, database, who)
			const lines = (r: { readonly lines: ReadonlyArray<string> }) => Arr.join(r.lines, "; ")

			yield* Effect.forEach(
				[
					`CREATE ROLE "${instA}" LOGIN NOSUPERUSER CREATEDB CREATEROLE PASSWORD 'pw_a'`,
					`GRANT CREATE, CONNECT ON DATABASE "${database}" TO "${instA}" WITH GRANT OPTION`,
					`CREATE ROLE "${instB}" LOGIN NOSUPERUSER CREATEDB CREATEROLE PASSWORD 'pw_b'`,
					`GRANT CREATE, CONNECT ON DATABASE "${database}" TO "${instB}" WITH GRANT OPTION`
				],
				(sql) => rows(member, database, sql)
			)

			const cleanupInstallers = Effect.forEach(
				[
					`REVOKE ALL ON DATABASE "${database}" FROM "${instA}" CASCADE`,
					`REASSIGN OWNED BY "${instA}" TO CURRENT_USER`,
					`REVOKE ALL ON DATABASE "${database}" FROM "${instB}" CASCADE`,
					`REASSIGN OWNED BY "${instB}" TO CURRENT_USER`
				],
				(sql) => Effect.ignore(rows(member, database, sql))
			).pipe(
				Effect.andThen(dropRoles(member, database, "MigRootA")),
				Effect.andThen(dropRoles(member, database, "MigRootB")),
				Effect.andThen(
					Effect.forEach(
						[
							`DROP OWNED BY "${instA}"`,
							`DROP ROLE IF EXISTS "${instA}"`,
							`DROP OWNED BY "${instB}"`,
							`DROP ROLE IF EXISTS "${instB}"`
						],
						(sql) => Effect.ignore(rows(member, database, sql))
					)
				)
			)

			yield* Effect.gen(function* () {
				const d1 = yield* run(["migrate", "new", "grizzle.config.ts", "init"], asSuperuser)
				assert.equal(d1.status, 0, `migrate new init: ${lines(d1)}`)
				const g1 = yield* run(["generate", "grizzle.config.ts"], asSuperuser)
				assert.equal(g1.status, 0, `generate init: ${lines(g1)}`)

				const migA1 = yield* run(
					["migrate", "grizzle.config.ts", "--root", "MigRootA", "--lock-wait", "5"],
					runnerA
				)
				assert.deepEqual(
					[migA1.status, ...migA1.lines],
					[0, "migrations/MigRootA/1_init applied"],
					`inst_a --root MigRootA applies only MigRootA: ${lines(migA1)}`
				)
				const installedSchemasAfterA1 = yield* rows(
					member,
					database,
					"SELECT nspname FROM pg_catalog.pg_namespace WHERE nspname IN ('MigRootA', '__grizzle__MigRootA', 'MigRootB', '__grizzle__MigRootB') ORDER BY 1"
				)
				assert.deepEqual(
					installedSchemasAfterA1,
					["MigRootA", "__grizzle__MigRootA"],
					"MigRootB schemas must remain completely absent after --root MigRootA"
				)

				yield* fs.writeFileString(
					`${dir}/migroota.schema.ts`,
					independentSchema("MigRootA", "ItemA", 12_000)
				)
				yield* fs.writeFileString(
					`${dir}/migrootb.schema.ts`,
					independentSchema("MigRootB", "ItemB", 12_000)
				)
				const d2 = yield* run(["migrate", "new", "grizzle.config.ts", "expand"], asSuperuser)
				assert.equal(d2.status, 0, `migrate new expand: ${lines(d2)}`)
				const g2 = yield* run(["generate", "grizzle.config.ts"], asSuperuser)
				assert.equal(g2.status, 0, `generate expand: ${lines(g2)}`)

				const noRootAsB = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "5"], runnerB)
				assert.equal(
					noRootAsB.status,
					1,
					`migrate without --root as inst_b must be refused: ${lines(noRootAsB)}`
				)
				assert.ok(
					noRootAsB.lines.length > 0 &&
						Arr.every(noRootAsB.lines, (l) =>
							Str.startsWith(
								"MigRootA GZ0927 the managedAdministrator installer holds no ADMIN OPTION on the installation's role "
							)(l)
						),
					`expected GZ0927 on MigRootA roles, got: ${lines(noRootAsB)}`
				)
				const bStillAbsent = yield* rows(
					member,
					database,
					"SELECT nspname FROM pg_catalog.pg_namespace WHERE nspname IN ('MigRootB', '__grizzle__MigRootB') ORDER BY 1"
				)
				assert.deepEqual(bStillAbsent, [], "refused all-root migrate must leave MigRootB absent")

				const migB = yield* run(
					["migrate", "grizzle.config.ts", "--root", "MigRootB", "--lock-wait", "5"],
					runnerB
				)
				assert.deepEqual(
					[migB.status, ...migB.lines],
					[0, "migrations/MigRootB/1_init applied", "migrations/MigRootB/2_expand applied"],
					`inst_b --root MigRootB applies only MigRootB folders: ${lines(migB)}`
				)
				const gensA = yield* rows(
					member,
					database,
					'SELECT folder FROM "__grizzle__MigRootA".generation ORDER BY generation_ordinal'
				)
				const gensB = yield* rows(
					member,
					database,
					'SELECT folder FROM "__grizzle__MigRootB".generation ORDER BY generation_ordinal'
				)
				assert.deepEqual(gensA, ["1_init"], "MigRootA must stay untouched at generation 1")
				assert.deepEqual(gensB, ["1_init", "2_expand"], "MigRootB must have both folders applied")

				const holder = yield* session(member, database)
				yield* Effect.promise(() => holder.query("BEGIN"))
				yield* Effect.promise(() =>
					holder.query(
						'LOCK TABLE "__grizzle__MigRootA".generation, "__grizzle__MigRootA".migration_history IN SHARE ROW EXCLUSIVE MODE'
					)
				)
				const migBWhileALocked = yield* run(
					["migrate", "grizzle.config.ts", "--root", "MigRootB", "--lock-wait", "2", "--report"],
					runnerB
				).pipe(Effect.ensuring(Effect.promise(() => holder.query("ROLLBACK"))))
				assert.equal(
					migBWhileALocked.status,
					0,
					`--root MigRootB must not wait on MigRootA's history lock: ${lines(migBWhileALocked)}`
				)
				assert.ok(
					migBWhileALocked.lines[0] === "migrations/MigRootB/1_init already applied" &&
						migBWhileALocked.lines[1] === "migrations/MigRootB/2_expand already applied" &&
						Str.startsWith("grizzle migrate: mainRoundTrips=")(migBWhileALocked.lines[2] ?? ""),
					`expected MigRootB already applied + report line, got: ${lines(migBWhileALocked)}`
				)

				const unknownRoot = yield* run(
					["migrate", "grizzle.config.ts", "--root", "NoSuchRoot", "--lock-wait", "5"],
					runnerB
				)
				assert.deepEqual(
					[unknownRoot.status, ...unknownRoot.lines],
					[2, 'grizzle GZ0903 --root NoSuchRoot: "NoSuchRoot" is no installation of this project'],
					`unknown --root must refuse cleanly with GZ0903 exit 2: ${lines(unknownRoot)}`
				)

				const migA2 = yield* run(
					["migrate", "grizzle.config.ts", "--root=MigRootA", "--lock-wait=5"],
					runnerA
				)
				assert.deepEqual(
					[migA2.status, ...migA2.lines],
					[0, "migrations/MigRootA/1_init already applied", "migrations/MigRootA/2_expand applied"],
					`inst_a --root=MigRootA advances only MigRootA: ${lines(migA2)}`
				)
			}).pipe(Effect.ensuring(cleanupInstallers))
		})
	)

const runPublisherReaderBundle = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-migroot-pub-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, bundleConfig)
			yield* fs.writeFileString(`${dir}/migrootpub.schema.ts`, pubSchema)
			yield* fs.writeFileString(`${dir}/migrootsub.schema.ts`, subSchema)

			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const lines = (r: { readonly lines: ReadonlyArray<string> }) => Arr.join(r.lines, "; ")

			const cleanup = Effect.andThen(
				dropRoles(member, database, "MigRootSub"),
				dropRoles(member, database, "MigRootPub")
			)

			yield* Effect.gen(function* () {
				const gen = yield* run(["generate", "grizzle.config.ts"])
				assert.equal(gen.status, 0, `generate: ${lines(gen)}`)
				const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
				assert.equal(drafted.status, 0, `migrate new: ${lines(drafted)}`)

				const pubAdminText = yield* fs.readFileString(`${dir}/admin/MigRootPub.ts`)
				const subAdminText = yield* fs.readFileString(`${dir}/admin/MigRootSub.ts`)
				assert.ok(Str.includes("position: 0")(pubAdminText), "MigRootPub is at bundle position 0")
				assert.ok(Str.includes("position: 1")(subAdminText), "MigRootSub is at bundle position 1")

				const migPub = yield* run([
					"migrate",
					"grizzle.config.ts",
					"--root",
					"MigRootPub",
					"--lock-wait",
					"5"
				])
				assert.deepEqual(
					[migPub.status, ...migPub.lines],
					[0, "migrations/MigRootPub/1_init applied"],
					`--root MigRootPub applies only publisher: ${lines(migPub)}`
				)
				const subAbsent = yield* rows(
					member,
					database,
					"SELECT nspname FROM pg_catalog.pg_namespace WHERE nspname IN ('MigRootSub', '__grizzle__MigRootSub', '__grizzle__MigRootSub__imports') ORDER BY 1"
				)
				assert.deepEqual(subAbsent, [], "MigRootSub must stay absent after --root MigRootPub")

				const client = yield* session(member, database)
				yield* Effect.promise(() =>
					client.query('INSERT INTO "MigRootPub"."Item" VALUES (1, 10), (2, 20)')
				)

				const migSub = yield* run([
					"migrate",
					"grizzle.config.ts",
					"--root",
					"MigRootSub",
					"--lock-wait",
					"5"
				])
				assert.deepEqual(
					[migSub.status, ...migSub.lines],
					[0, "migrations/MigRootSub/1_init applied"],
					`--root MigRootSub succeeds at bundle position 1 once publisher is migrated: ${lines(migSub)}`
				)

				const barrierViews = yield* rows(
					member,
					database,
					"SELECT c.relname FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE c.relkind = 'v' AND n.nspname = '__grizzle__MigRootSub__imports' ORDER BY 1"
				)
				assert.ok(barrierViews.length >= 1, "MigRootSub created its barrier view")
				const viewName = barrierViews[0] ?? assert.fail("expected barrier view")
				yield* Effect.promise(() => client.query('SET ROLE "r__MigRootSub__analyst"'))
				const readResult = yield* Effect.promise(() =>
					client.query<{ id: number }>(
						`SELECT id FROM "__grizzle__MigRootSub__imports"."${viewName}" ORDER BY id`
					)
				).pipe(Effect.ensuring(Effect.promise(() => client.query("RESET ROLE"))))
				assert.deepEqual(
					Arr.map(readResult.rows, (r) => String(r.id)),
					["1", "2"],
					"MigRootSub analyst reads MigRootPub rows through its barrier view"
				)

				const migAll = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
				assert.deepEqual(
					[migAll.status, ...migAll.lines],
					[
						0,
						"migrations/MigRootPub/1_init already applied",
						"migrations/MigRootSub/1_init already applied"
					],
					`no-flag migrate preserves full bundle apply order: ${lines(migAll)}`
				)
			}).pipe(Effect.ensuring(cleanup))
		})
	)

/** `grizzle migrate --root <key>` isolates rights checks, locks, and folder applications to the chosen root on PostgreSQL 19. */
export const migrateRootAppliesAndChecksOnlyTheChosenInstallation = property.exhaust(
	finite<Scenario>((source) => source.draw(element(scenarios))),
	{
		needs: { checkout: Checkout.dir, db: Database.fresh(empty) },
		situations: [...scenarios] satisfies ReadonlyArray<Reached<Scenario>>,
		check:
			({ checkout, db }, c: Case<Scenario>) =>
			(scenario) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(scenario)
						const checkoutRoot = yield* checkout
						const clone = yield* db
						if (scenario === "separate-installers") {
							yield* runSeparateInstallers(checkoutRoot, clone.member, clone.name)
						} else {
							yield* runPublisherReaderBundle(checkoutRoot, clone.member, clone.name)
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/apply.ts migrate --root <key> isolation and same-bundle reader ordering on PostgreSQL 19"
		},
		box: "separate managed administrators (inst_a / inst_b, GZ0927, lock isolation, unknown root GZ0903) and same-bundle publisher/reader (position 0 -> position 1)",
		kept: [],
		kills: []
	}
)
