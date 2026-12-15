/**
 * A two-installation install of the barrier on stock PostgreSQL 19: compiler/ddl's PublishedTest writes, for a checked
 * bundle of QTI (publishing Qti.items, Item's id and title, to Wbr's visitor) and the e2e fixture (importing it as
 * Zone), every installation's barrier objects, the publisher's first (compiler/ddl/test/golden/published.Qti-Wbr.sql:
 * QTI's publisher role, published schema and source view; then Wbr's import role, imports schema, its offer on the
 * source view and its barrier view). Over QTI's relation and Wbr's read roles, which the installations' own objects
 * make, they install in one transaction, each barrier view created as its owner. Then the visitor reads its barrier
 * view; it is refused the source view and the relation (42501), and Wbr's other principal is refused the visitor's
 * view (42501); and the publisher dropping a column the offered source view reads is refused (2BP01), so no consumer
 * loses a column it reads.
 *
 * Oracle: the specification, Ddl.Published's header and Neon barrier-1 verdicts Q1-Q3.
 */

import { assert } from "@bjornpagen/testing/assert"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
import { Checkout } from "@bjornpagen/testing/checkout"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { Checkout } from "@bjornpagen/testing/checkout"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { Checkout } from "@bjornpagen/testing/checkout"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
=======
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import * as Pg from "pg"

/**
 * The CPU a worker may spend building the template: an empty database.
 *
 * @limitKind provisional
 * @owner the barrier's PostgreSQL test (test/pg/admin)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 10_000

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const goldenFile = new URL(
	"../../../compiler/ddl/test/golden/published.Qti-Wbr.sql",
	import.meta.url
).pathname
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** The install's golden, as the checkout holds it (Checkout.dir, so a kill's mutant of it on disk is what a case reads). */
const goldenFile = "compiler/ddl/test/golden/published.Qti-Wbr.sql"

/** The statement that creates the importing schema's barrier view, up to the view's name. */
const barrierView = 'CREATE VIEW "__grizzle__Wbr__imports".'
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

const empty = Template.database({
	declaredIn: import.meta,
	name: "published",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const superuser = (member: PgMember, database: string) =>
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

/** The cluster's roles the install makes and the test's own, each dropped after the case. */
const roles = ["Qti__publisher", "Wbr__importer", "r__Wbr__visitor", "r__Wbr__other"] as const

/** A statement's SQLSTATE, or "ok". */
const stateOf = (client: Pg.Client, sql: string) =>
	Effect.promise(() =>
		client.query(sql).then(
			() => "ok",
			(e: unknown) => (e instanceof Pg.DatabaseError ? String(e.code) : "no server error")
		)
	)

export const aConsumerReadsAPublisherThroughItsBarrierViewAlone = property.exhaust(
	finite((source) => source.draw(element(["Qti publishing to Wbr"]))),
	{
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		needs: { db: Database.fresh(empty) },
		situations: [],
		check:
			({ db }) =>
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		needs: { checkout: Checkout.dir, db: Database.fresh(empty) },
		situations: [],
		check:
			({ checkout, db }) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const fs = yield* FileSystem.FileSystem
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
						const golden = yield* Effect.orDie(fs.readFileString(goldenFile))
=======
						const golden = yield* Effect.orDie(
							fs.readFileString(`${yield* checkout}/${goldenFile}`)
						)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
						const golden = yield* Effect.orDie(
							fs.readFileString(`${yield* checkout}/${goldenFile}`)
						)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
						const golden = yield* Effect.orDie(
							fs.readFileString(`${yield* checkout}/${goldenFile}`)
						)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						const clone = yield* db
						const client = yield* superuser(clone.member, clone.name)
						const q = (sql: string) => Effect.promise(() => client.query(sql))
						yield* Effect.acquireRelease(
							q(
								`CREATE ROLE "r__Wbr__visitor" NOLOGIN; CREATE ROLE "r__Wbr__other" NOLOGIN; CREATE SCHEMA "Qti"; CREATE TABLE "Qti"."Item" (id int4 PRIMARY KEY, title int4 NOT NULL); INSERT INTO "Qti"."Item" VALUES (1, 10), (2, 20)`
							),
							() =>
								Effect.promise(() =>
									client.query(
										`RESET ROLE; DROP SCHEMA IF EXISTS "__grizzle__Wbr__imports", "__grizzle__Qti__published", "Qti" CASCADE; ${Arr.join(
											Arr.map(roles, (r) => `DROP OWNED BY "${r}"; DROP ROLE IF EXISTS "${r}"`),
											"; "
										)}`
									)
								)
						)
						const uncommented = Arr.join(
							Arr.filter(Str.split(golden, "\n"), (l) => !Str.startsWith("--")(l)),
							"\n"
						)
						const body = Arr.filter(
							Arr.map(Str.split(uncommented, ";\n"), Str.trim),
							Str.isNonEmpty
						)
						yield* q(`BEGIN; ${Arr.join(body, "; ")}; COMMIT`)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
						yield* q(`SET ROLE "r__Wbr__visitor"`)
						const read = yield* Effect.promise(() =>
							client.query<{ id: number }>(
								`SELECT id FROM "__grizzle__Wbr__imports"."visitor__Zone" ORDER BY id`
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						/** The visitor's barrier view, as the install names it. */
						const visitorView = Arr.findFirst(body, Str.startsWith(barrierView)).pipe(
							Option.map((statement) =>
								Arr.getUnsafe(Str.split(Str.slice(barrierView.length)(statement), " "), 0)
							),
							Option.getOrElse(() =>
								assert.fail(`the install creates the visitor's barrier view: ${golden}`)
							)
						)
						yield* q(`SET ROLE "r__Wbr__visitor"`)
						const read = yield* Effect.promise(() =>
							client.query<{ id: number }>(
								`SELECT id FROM "__grizzle__Wbr__imports".${visitorView} ORDER BY id`
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
							)
						)
						assert.deepEqual(
							Arr.map(read.rows, (r) => r.id),
							[1, 2],
							"the visitor reads the publisher's rows through its barrier view"
						)
						const sourceRead = yield* stateOf(
							client,
							`SELECT id FROM "__grizzle__Qti__published"."items"`
						)
						assert.equal(sourceRead, "42501", "the visitor is refused the source view")
						const relationRead = yield* stateOf(client, `SELECT id FROM "Qti"."Item"`)
						assert.equal(relationRead, "42501", "the visitor is refused the publisher's relation")
						yield* q(`RESET ROLE; SET ROLE "r__Wbr__other"`)
						const otherRead = yield* stateOf(
							client,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
							`SELECT id FROM "__grizzle__Wbr__imports"."visitor__Zone"`
=======
							`SELECT id FROM "__grizzle__Wbr__imports".${visitorView}`
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
							`SELECT id FROM "__grizzle__Wbr__imports".${visitorView}`
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
							`SELECT id FROM "__grizzle__Wbr__imports".${visitorView}`
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						)
						assert.equal(
							otherRead,
							"42501",
							"a principal the publication is not offered to is refused the visitor's view"
						)
						yield* q(`RESET ROLE`)
						const dropped = yield* stateOf(client, `ALTER TABLE "Qti"."Item" DROP COLUMN title`)
						assert.equal(
							dropped,
							"2BP01",
							"the publisher dropping a column the offered source reads is refused"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "Ddl.Published's header and Neon barrier-1 verdicts Q1-Q3"
		},
		box: "QTI publishing Item's id and title to Wbr's visitor, installed by phase on one database",
		kept: [],
		kills: [
			{
				file: "compiler/ddl/test/golden/published.Qti-Wbr.sql",
				original:
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
					'GRANT SELECT ("id") ON TABLE "__grizzle__Wbr__imports"."visitor__Zone" TO "r__Wbr__visitor"',
=======
					'GRANT SELECT ("id") ON TABLE "__grizzle__Wbr__imports".pb__pijh6rmznp7hwcoh4humcshao4tf6ba6ojs5fagkmxhurpf25wea TO "r__Wbr__visitor"',
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					'GRANT SELECT ("id") ON TABLE "__grizzle__Wbr__imports".pb__pijh6rmznp7hwcoh4humcshao4tf6ba6ojs5fagkmxhurpf25wea TO "r__Wbr__visitor"',
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					'GRANT SELECT ("id") ON TABLE "__grizzle__Wbr__imports".pb__pijh6rmznp7hwcoh4humcshao4tf6ba6ojs5fagkmxhurpf25wea TO "r__Wbr__visitor"',
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				replacement:
					'GRANT SELECT ("id") ON TABLE "__grizzle__Qti__published"."items" TO "r__Wbr__visitor"',
				why: "A principal granted the source view directly reads past its barrier view."
			}
		]
	}
)
