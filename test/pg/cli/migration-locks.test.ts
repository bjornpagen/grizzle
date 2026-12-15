/**
 * A migration's lock demand on stock PostgreSQL 19, through the public command line: gate one's QTI project
 * (test/fixtures/next-gate) drafted (`grizzle migrate new`) and generated (`grizzle generate`), whose admin module
 * states `migrationLocks` (the compiler's Migrate.Demand), then applied to a fresh database by `grizzle migrate` under an
 * event trigger that records, at the end of every DDL command, the migrating backend's distinct lock tags: the last
 * record, the transaction's tags once its last statement that can take a new one ran, is exactly `migrationLocks`
 * (every tag one entry, as if none took a fast-path slot). The probe's own schema starts with pg_
 * (allow_system_table_mods), which the owner fence skips; its table and that table's TOAST are left out of each record.
 * The refusal of a first install past the server's whole lock table (GZ0930, before BEGIN) is apply.ts lockTableHolds.
 *
 * It runs the engine the Idris gate built in the checkout (compiler/compile/build/exec/grizzle-compile), a build output no
 * checkout copy a mutant runs in holds, so it states no kill.
 *
 * Oracle: PostgreSQL 19.0's own pg_locks.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option } from "effect"
import { asSuperuser, dropRoles, gateProjectAt, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the migration-locks test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "migration-locks",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "TimebackLists"

/** The admin module's stated lock demand of its migration, its count captured. */
const MIGRATION_LOCKS = regex("migrationLocks: (\\d+)")

/** The probe, statement by statement: an event trigger recording the backend's distinct lock tags at the end of every DDL command. */
const probe: ReadonlyArray<string> = [
	"DO $$ BEGIN PERFORM set_config('allow_system_table_mods', 'on', true); CREATE SCHEMA pg_probe; END $$",
	"CREATE TABLE pg_probe.held (at int8 GENERATED ALWAYS AS IDENTITY, n int8 NOT NULL)",
	`CREATE FUNCTION pg_probe.snap() RETURNS event_trigger LANGUAGE plpgsql AS $$
DECLARE mine oid[];
BEGIN
  SELECT array_agg(o) INTO mine FROM (
    SELECT 'pg_probe.held'::regclass::oid AS o UNION ALL SELECT 'pg_catalog.pg_locks'::regclass::oid
    UNION ALL SELECT reltoastrelid FROM pg_class WHERE oid = 'pg_probe.held'::regclass
    UNION ALL SELECT c.oid FROM pg_class c WHERE c.relname = 'pg_toast_' || 'pg_probe.held'::regclass::oid || '_index'
    UNION ALL SELECT 'pg_probe.held_at_seq'::regclass::oid) s;
  INSERT INTO pg_probe.held (n)
    SELECT count(*) FROM (SELECT DISTINCT locktype, relation, classid, objid, objsubid, virtualxid, transactionid
      FROM pg_locks WHERE pid = pg_backend_pid() AND NOT (locktype = 'relation' AND relation = ANY (mine))) l;
END $$`,
	"CREATE EVENT TRIGGER grizzle_probe ON ddl_command_end EXECUTE FUNCTION pg_probe.snap()"
]

/** The probe's objects dropped, so the database's next use finds none. */
const probeDropped: ReadonlyArray<string> = [
	"DROP EVENT TRIGGER grizzle_probe",
	"DO $$ BEGIN PERFORM set_config('allow_system_table_mods', 'on', true); DROP SCHEMA pg_probe CASCADE; END $$"
]

/**
 * A migration holds exactly the lock-table entries its admin module states: gate one's project, its fresh install's
 * one transaction measured against `migrationLocks`.
 */
export const aMigrationHoldsExactlyItsStatedLocks = property.exhaust(
	finite((source) => source.draw(element(["gate one's QTI project, installed fresh"]))),
	{
		needs: { fresh: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ fresh, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const db = yield* fresh
						const fs = yield* FileSystem.FileSystem
						const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-migration-locks-" })
						yield* gateProjectAt(checkoutRoot, dir)
						yield* dropRoles(db.member, db.name, root)
						const run = (argv: ReadonlyArray<string>) =>
							grizzle(checkoutRoot, dir, argv, db.member, db.name, asSuperuser)
						const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
						assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
						const generated = yield* run(["generate", "grizzle.config.ts"])
						assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
						const admin = yield* fs.readFileString(`${dir}/admin/${root}.ts`)
						const stated = Option.match(Option.fromNullishOr(MIGRATION_LOCKS.exec(admin)), {
							onNone: () => assert.fail("the admin module states its migration's lock demand"),
							onSome: ([, locks]) => Number(locks)
						})
						assert.ok(stated > 0, "the admin module states its migration's lock demand")
						yield* Effect.forEach(probe, (sql) => rows(db.member, db.name, sql), { discard: true })
						const measured = yield* Effect.gen(function* () {
							const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
							assert.deepEqual(
								[applied.status, ...applied.lines],
								[0, `migrations/${root}/1_init applied`],
								"migrate applies the fresh install"
							)
							return yield* rows(
								db.member,
								db.name,
								"SELECT n FROM pg_probe.held ORDER BY at DESC LIMIT 1"
							)
						}).pipe(
							Effect.ensuring(
								Effect.ignore(
									Effect.forEach(probeDropped, (sql) => rows(db.member, db.name, sql), {
										discard: true
									})
								).pipe(Effect.andThen(Effect.ignore(dropRoles(db.member, db.name, root))))
							)
						)
						assert.deepEqual(
							measured,
							[String(stated)],
							"the migration's transaction holds exactly the lock tags its admin module states"
						)
					})
				),
		oracle: { kind: "second-implementation", name: "PostgreSQL 19.0's pg_locks" },
		box: "gate one's QTI project drafted, generated and applied fresh under a probe of the migrating backend's lock tags",
		kept: [],
		kills: []
	}
)
