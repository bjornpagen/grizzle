/**
 * An update program's let on PostgreSQL 19, through compiler/lower/test/pg19-lets.sh: lets.desc's generated DDL
 * (test/fixtures/lets) installs whole on a fresh database of a cluster member, and `release`, whose let `held` both
 * its changes read, reads the let's relation once a call (its own split read), writes each held item's release and
 * receipt, and changes nothing for a holder holding nothing. The script runs as itself, from the checkout the property
 * is given, with the member's socket, port and bootstrap superuser; it creates and drops its own database and roles.
 *
 * Oracle: the specification the script states, against PostgreSQL's own answers (its count of the transaction's scans,
 * its plans).
 *
 * Features: the script's run.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { Effect, FileSystem, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

/**
 * The CPU a worker may spend building the template: an empty database, which gives the case a cluster member.
 *
 * @limitKind provisional
 * @owner the lowering's let test (test/pg/lower)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 10_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "pg19-lets",
	content: "an empty database, for its member",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (_: TemplateDatabase) => Effect.void
})

/** A line each check prints once it held: a run that skipped one never prints it. */
const finalLines = [
	"pg19-lets: one call reads the let's relation once, though two changes and a read-back read the let",
	"pg19-lets: the read-back reads the let's value the call fixed: each held item released, at its shelf",
	"pg19-lets: each held item is released at its shelf",
	"pg19-lets: each held item is received",
	"pg19-lets: a holder holding nothing changes nothing",
	"pg19-lets: a later stratum's let reads what the strata before it wrote",
	"pg19-lets: of the call's plans one reads Holding, and the receipt's insert reads the let's rows by unnest"
] as const

/** pg19-lets.sh passes on a member of the test cluster. */
export const anUpdateProgramsLetIsReadOnceOnPostgres = property.exhaust(
	finite((source) => source.draw(element(["run"] as const))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const dir = yield* checkout
						const fs = yield* FileSystem.FileSystem
						yield* Effect.forEach(
							[
								`${dir}/compiler/lower/test/pg19-lets.sh`,
								`${dir}/compiler/lower/test/golden/lets/lets.ddl.sql`,
								`${dir}/compiler/lower/test/golden/lets/lets.statements.sql`
							],
							(f) => Effect.orDie(fs.readFileString(f)),
							{ discard: true }
						)
						const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
						const handle = yield* Effect.orDie(
							spawner.spawn(
								ChildProcess.make("bash", [`${dir}/compiler/lower/test/pg19-lets.sh`], {
									cwd: dir,
									env: {
										PGHOST: clone.member.socket,
										PGPORT: String(clone.member.port),
										PGUSER: bootstrapSuperuser(),
										PGDATABASE: "postgres",
										BASH_ENV: "/dev/null"
									},
									extendEnv: true
								})
							)
						)
						const [stdout, stderr, status] = yield* Effect.orDie(
							Effect.all(
								[
									handle.stdout.pipe(Stream.decodeText, Stream.mkString),
									handle.stderr.pipe(Stream.decodeText, Stream.mkString),
									handle.exitCode
								],
								{ concurrency: "unbounded" }
							)
						)
						assert.equal(
							Number(status),
							0,
							`pg19-lets.sh ended ${String(status)}:\n${stderr}\n${stdout}`
						)
						for (const done of finalLines) {
							assert.ok(
								Str.includes(done)(stdout),
								`pg19-lets.sh never reported: ${done}\n${stdout}`
							)
						}
					})
				),
		oracle: { kind: "specification", name: "compiler/lower/test/pg19-lets.sh's expectations" },
		box: "the lowering's lets golden (release, stock) installed and called on one member",
		kept: [],
		kills: [
			{
				file: "compiler/lower/test/golden/lets/lets.ddl.sql",
				original:
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
					'INSERT INTO "Lets"."Receipt" AS g__1 ("holder", "item") SELECT $1 AS "holder", g__0."item" AS "item" FROM unnest(p__2) AS g__0("item")',
				replacement:
					'INSERT INTO "Lets"."Receipt" AS g__1 ("holder", "item") SELECT $1 AS "holder", g__0."item" AS "item" FROM (SELECT h."item" FROM "Lets"."Holding" AS h WHERE h."holder" = $1) AS g__0("item")',
=======
					'SELECT $1 AS "holder", g__0."item" AS "item" FROM unnest(p__2) AS g__0("item") ORDER BY',
				replacement:
					'SELECT $1 AS "holder", g__0."item" AS "item" FROM (SELECT h."item" FROM "Lets"."Holding" AS h WHERE h."holder" = $1) AS g__0("item") ORDER BY',
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					'SELECT $1 AS "holder", g__0."item" AS "item" FROM unnest(p__2) AS g__0("item") ORDER BY',
				replacement:
					'SELECT $1 AS "holder", g__0."item" AS "item" FROM (SELECT h."item" FROM "Lets"."Holding" AS h WHERE h."holder" = $1) AS g__0("item") ORDER BY',
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					'SELECT $1 AS "holder", g__0."item" AS "item" FROM unnest(p__2) AS g__0("item") ORDER BY',
				replacement:
					'SELECT $1 AS "holder", g__0."item" AS "item" FROM (SELECT h."item" FROM "Lets"."Holding" AS h WHERE h."holder" = $1) AS g__0("item") ORDER BY',
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				why: "A let inlined into a change that reads it is evaluated again: a call reads the let's relation twice, and the let's value is no longer fixed at its stratum's start."
			}
		]
	}
)
