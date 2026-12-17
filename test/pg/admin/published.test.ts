/**
 * A two-installation install of the barrier on stock PostgreSQL 19: PublishedTest writes, for a checked
 * bundle of QTI (publishing Qti.items, Item's id and title, to Wbr's visitor) and the e2e fixture (importing it as
 * Zone), every installation's barrier objects, the publisher's first (compiler/test/ddl/golden/published.Qti-Wbr.sql:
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
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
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

/** The install's golden, as the checkout holds it (Checkout.dir, so a kill's mutant of it on disk is what a case reads). */
const goldenFile = "compiler/test/ddl/golden/published.Qti-Wbr.sql"

/** The statement that creates the importing schema's barrier view, up to the view's name. */
const barrierView = 'CREATE VIEW "__grizzle__Wbr__imports".'

const empty = Template.database({
	declaredIn: import.meta,
	name: "published",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const connectAs = (member: PgMember, database: string, user: string, password: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client({
				host: member.socket,
				port: member.port,
				user,
				password,
				database
			})
			return client.connect().then(() => client)
		}),
		(client) => Effect.promise(() => client.end())
	)

const superuser = (member: PgMember, database: string) =>
	connectAs(member, database, bootstrapSuperuser(), "")

/** The non-superuser installer role exercising managedAdministrator barrier grants and drops. */
const managedAdmin = "published__managed_admin"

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
	finite((source) => source.draw(element(["bootstrapSuperuser", "managedAdministrator"] as const))),
	{
		needs: { checkout: Checkout.dir, db: Database.fresh(empty) },
		situations: [],
		check:
			({ checkout, db }) =>
			(installerKind) =>
				Effect.scoped(
					Effect.gen(function* () {
						const fs = yield* FileSystem.FileSystem
						const golden = yield* Effect.orDie(
							fs.readFileString(`${yield* checkout}/${goldenFile}`)
						)
						const clone = yield* db
						const admin = yield* superuser(clone.member, clone.name)
						const qAdmin = (sql: string) => Effect.promise(() => admin.query(sql))
						yield* Effect.acquireRelease(
							installerKind === "managedAdministrator"
								? qAdmin(
										`DO $$ BEGIN CREATE ROLE "${managedAdmin}" LOGIN NOSUPERUSER CREATEROLE CREATEDB NOBYPASSRLS PASSWORD 'installer'; EXCEPTION WHEN duplicate_object THEN NULL; END $$; GRANT CREATE, CONNECT ON DATABASE "${clone.name}" TO "${managedAdmin}" WITH GRANT OPTION`
									)
								: Effect.void,
							() =>
								Effect.promise(() =>
									admin.query(
										`RESET ROLE; DROP SCHEMA IF EXISTS "__grizzle__Wbr__imports", "__grizzle__Qti__published", "Qti" CASCADE; ${Arr.join(
											Arr.map(roles, (r) => `DROP OWNED BY "${r}"; DROP ROLE IF EXISTS "${r}"`),
											"; "
										)}${
											installerKind === "managedAdministrator"
												? `; DROP OWNED BY "${managedAdmin}"; DROP ROLE IF EXISTS "${managedAdmin}"`
												: ""
										}`
									)
								)
						)
						const client =
							installerKind === "managedAdministrator"
								? yield* connectAs(clone.member, clone.name, managedAdmin, "installer")
								: admin
						const q = (sql: string) => Effect.promise(() => client.query(sql))
						yield* q(
							`CREATE ROLE "r__Wbr__visitor" NOLOGIN; CREATE ROLE "r__Wbr__other" NOLOGIN; CREATE SCHEMA "Qti"; CREATE TABLE "Qti"."Item" (id int4 PRIMARY KEY, title int4 NOT NULL); INSERT INTO "Qti"."Item" VALUES (1, 10), (2, 20)`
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
						/** The visitor's barrier view, as the install names it. */
						const visitorView = Arr.findFirst(body, Str.startsWith(barrierView)).pipe(
							Option.map((statement) =>
								Arr.getUnsafe(Str.split(Str.slice(barrierView.length)(statement), " "), 0)
							),
							Option.getOrElse(() =>
								assert.fail(`the install creates the visitor's barrier view: ${golden}`)
							)
						)
						const sourceViews = yield* Effect.promise(() =>
							admin.query<{ relname: string }>(
								`SELECT c.relname FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname = '__grizzle__Qti__published' AND c.relkind = 'v' ORDER BY 1`
							)
						)
						const sourceView = Arr.head(sourceViews.rows).pipe(
							Option.map((r) => r.relname),
							Option.getOrElse(() =>
								assert.fail(`the install creates the publisher's source view: ${golden}`)
							)
						)
						assert.ok(
							sourceViews.rows.length === 1 && Str.startsWith("ps__")(sourceView),
							`__grizzle__Qti__published holds one content-named source view (ps__…): ${sourceView}`
						)
						yield* qAdmin(`SET ROLE "r__Wbr__visitor"`)
						const read = yield* Effect.promise(() =>
							admin.query<{ id: number }>(
								`SELECT id FROM "__grizzle__Wbr__imports".${visitorView} ORDER BY id`
							)
						)
						assert.deepEqual(
							Arr.map(read.rows, (r) => r.id),
							[1, 2],
							"the visitor reads the publisher's rows through its barrier view"
						)
						const sourceRead = yield* stateOf(
							admin,
							`SELECT id FROM "__grizzle__Qti__published"."${sourceView}"`
						)
						assert.equal(sourceRead, "42501", "the visitor is refused the source view")
						const relationRead = yield* stateOf(admin, `SELECT id FROM "Qti"."Item"`)
						assert.equal(relationRead, "42501", "the visitor is refused the publisher's relation")
						yield* qAdmin(`RESET ROLE; SET ROLE "r__Wbr__other"`)
						const otherRead = yield* stateOf(
							admin,
							`SELECT id FROM "__grizzle__Wbr__imports".${visitorView}`
						)
						assert.equal(
							otherRead,
							"42501",
							"a principal the publication is not offered to is refused the visitor's view"
						)
						yield* qAdmin(`RESET ROLE`)
						const dropped = yield* stateOf(client, `ALTER TABLE "Qti"."Item" DROP COLUMN title`)
						assert.equal(
							dropped,
							"2BP01",
							"the publisher dropping a column the offered source reads is refused"
						)
						yield* q(
							`BEGIN; GRANT "Wbr__importer" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE; REVOKE SELECT ("id") ON TABLE "__grizzle__Wbr__imports".${visitorView} FROM "r__Wbr__visitor"; DROP VIEW "__grizzle__Wbr__imports".${visitorView}; REVOKE "Wbr__importer" FROM CURRENT_USER; GRANT "Qti__publisher" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE; REVOKE SELECT ("id") ON TABLE "__grizzle__Qti__published"."${sourceView}" FROM "Wbr__importer"; DROP VIEW "__grizzle__Qti__published"."${sourceView}"; REVOKE "Qti__publisher" FROM CURRENT_USER; COMMIT`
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
				file: "compiler/test/ddl/golden/published.Qti-Wbr.sql",
				original:
					'GRANT SELECT ("id") ON TABLE "__grizzle__Wbr__imports".pb__njdbgiiqlqwzsquitcxtpivewqv6unljy75gfhgx7hnp5amujy7a TO "r__Wbr__visitor";',
				replacement:
					'GRANT SELECT ("id") ON TABLE "__grizzle__Wbr__imports".pb__njdbgiiqlqwzsquitcxtpivewqv6unljy75gfhgx7hnp5amujy7a TO "r__Wbr__visitor";\nGRANT USAGE ON SCHEMA "__grizzle__Qti__published" TO "r__Wbr__visitor";\nGRANT SELECT ("id") ON TABLE "__grizzle__Qti__published".ps__w3omqa2cnwu2bfqazpmvlpgx6srjvcstjq3x4vwqemymxlgutzmq TO "r__Wbr__visitor";',
				why: "A principal granted USAGE and SELECT on the real ps__* source view reads past its barrier view."
			},
			{
				file: "compiler/test/ddl/golden/published.Qti-Wbr.sql",
				original: 'GRANT USAGE ON SCHEMA "__grizzle__Wbr__imports" TO "r__Wbr__visitor";',
				replacement:
					'GRANT USAGE ON SCHEMA "__grizzle__Wbr__imports" TO "r__Wbr__visitor";\nGRANT USAGE ON SCHEMA "__grizzle__Wbr__imports" TO "r__Wbr__other";\nGRANT SELECT ("id") ON TABLE "__grizzle__Wbr__imports".pb__njdbgiiqlqwzsquitcxtpivewqv6unljy75gfhgx7hnp5amujy7a TO "r__Wbr__other";',
				why: "A principal the publication was not offered to reads through another principal's barrier view."
			},
			{
				file: "compiler/test/ddl/golden/published.Qti-Wbr.sql",
				original:
					'GRANT "Qti__publisher" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;\nGRANT SELECT ("id") ON TABLE "__grizzle__Qti__published".ps__w3omqa2cnwu2bfqazpmvlpgx6srjvcstjq3x4vwqemymxlgutzmq TO "Wbr__importer";\nREVOKE "Qti__publisher" FROM CURRENT_USER;',
				replacement:
					'GRANT SELECT ("id") ON TABLE "__grizzle__Qti__published".ps__w3omqa2cnwu2bfqazpmvlpgx6srjvcstjq3x4vwqemymxlgutzmq TO "Wbr__importer";',
				why: "A bare GRANT SELECT on a publisher-owned barrier view fails 42501 under a non-superuser managedAdministrator installer."
			}
		]
	}
)
