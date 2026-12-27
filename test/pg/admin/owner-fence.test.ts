/**
 * The admin module's owner fence (Grizzle.Emit.Admin's `ownerForeign`, its golden
 * compiler/test/lower/golden/boundary/admin.Shop.g.ts) on stock PostgreSQL 19: the schemas outside root Shop's own that
 * the migrating role owns, or holds an object it owns in, itself or through a role it is a member of. A migration role
 * whose other installation's schema is owned by another role is admitted (no row); one owning that schema, owning a
 * table in it, or a member of the role that owns it is refused, naming the schema, and one owning a table in the public
 * schema is refused naming public; a superuser, a member of every role (PostgreSQL 19's is_member_of_role), is refused
 * alike. The database's shared extensions schema and its system schemas are never another installation.
 *
 * Oracle: the specification, packages/run's AdminHistory.ownerForeign: the migrating role owns nothing outside the
 * installations it migrates.
 *
 * Features: how the migrating role reaches the other installation's schema.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import * as Pg from "pg"
import { admin } from "#lower-golden/boundary/admin.Shop.g.ts"

/**
 * The CPU a worker may spend building the template: the internals tables of one root.
 *
 * @limitKind provisional
 * @owner the admin owner fence's PostgreSQL test (test/pg/admin)
 * @unit milliseconds of CPU
 * @scope one template build of the internals tables on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 10_000

const adminFile = new URL("../../../compiler/test/ddl/golden/admin.Shop.sql", import.meta.url)
	.pathname

/** The internals' own objects: its schema, its tables and their foreign keys. */
const internalsDdl = (text: string): string =>
	Arr.join(
		Arr.filter(
			Str.split(text, "\n"),
			(l) =>
				Str.startsWith("CREATE SCHEMA ")(l) ||
				Str.startsWith("CREATE DOMAIN ")(l) ||
				Str.startsWith("CREATE TYPE ")(l) ||
				Str.startsWith("CREATE TABLE ")(l) ||
				Str.startsWith("ALTER TABLE ")(l)
		),
		"\n"
	)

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

const installed = Template.database({
	declaredIn: import.meta,
	name: "admin-owner-fence",
	content: "compiler/test/ddl/golden/admin.Shop.sql, its internals tables",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.scoped(
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const text = yield* Effect.orDie(fs.readFileString(adminFile))
				const client = yield* superuser(target.member, target.name)
				yield* Effect.promise(() => client.query(internalsDdl(text)))
			})
		)
})

/**
 * How the migrating role reaches another installation's schema: not at all (another role owns "Other"), as the owner
 * of "Other", of a table in it, as a member of its owner (one that does not inherit its privileges), as the owner of a
 * table in the public schema (whose own row is never another installation's, its objects are), or as a superuser.
 */
const reaches = [
	"Apart",
	"OwnsSchema",
	"OwnsObject",
	"MemberOfOwner",
	"OwnsInPublic",
	"Superuser"
] as const
type Reach = (typeof reaches)[number]

const quoted = (name: string): string => `"${name}"`

/** The statements that place "Other" and its table, owned per `reach`, under the clone's roles `a` (migrating) and `b`. */
const placing = (reach: Reach, a: string, b: string): ReadonlyArray<string> => [
	`CREATE SCHEMA "Other" AUTHORIZATION ${reach === "OwnsSchema" ? a : b}`,
	`CREATE TABLE "Other"."t" (x int4 NOT NULL)`,
	`ALTER TABLE "Other"."t" OWNER TO ${reach === "OwnsObject" ? a : b}`,
	...(reach === "MemberOfOwner" ? [`GRANT ${b} TO ${a} WITH INHERIT FALSE`] : []),
	...(reach === "OwnsInPublic"
		? [`CREATE TABLE public."t" (x int4 NOT NULL)`, `ALTER TABLE public."t" OWNER TO ${a}`]
		: [])
]

/** The schemas the fence names for `reach`. */
const bridged = (reach: Reach): Array<Array<string>> => {
	switch (reach) {
		case "Apart":
			return []
		case "OwnsInPublic":
			return [["public"]]
		case "OwnsSchema":
		case "OwnsObject":
		case "MemberOfOwner":
		case "Superuser":
			return [["Other"]]
	}
}

export const theOwnerFenceNamesEverySchemaTheMigratingRoleBridgesTo = property.exhaust(
	finite((source) => source.draw(element(reaches))),
	{
		needs: { db: Database.fresh(installed) },
		situations: [...reaches] satisfies ReadonlyArray<Reached<Reach>>,
		check:
			({ db }, c: Case<Reach>) =>
			(reach) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const client = yield* superuser(clone.member, clone.name)
						const a = quoted(`${clone.name}_a`)
						const b = quoted(`${clone.name}_b`)
						yield* Effect.acquireRelease(
							Effect.promise(() =>
								client.query(`CREATE ROLE ${a} NOLOGIN; CREATE ROLE ${b} NOLOGIN`)
							),
							() =>
								Effect.promise(() =>
									client.query(
										`RESET ROLE; DROP SCHEMA "Other" CASCADE; DROP TABLE IF EXISTS public."t"; DROP ROLE ${a}; DROP ROLE ${b}`
									)
								)
						)
						for (const s of placing(reach, a, b)) {
							yield* Effect.promise(() => client.query(s))
						}
						if (reach !== "Superuser") {
							yield* Effect.promise(() => client.query(`SET ROLE ${a}`))
						}
						const s = admin.history.ownerForeign
						const fenced = yield* Effect.promise(() =>
							client.query<Array<string>>({
								name: s.name,
								text: s.text,
								values: [],
								rowMode: "array"
							})
						)
						assert.deepEqual(
							Arr.map(fenced.fields, (f) => f.name),
							Arr.map(s.columns, (col) => col.name),
							"the fence's columns"
						)
						assert.deepEqual(
							fenced.rows,
							bridged(reach),
							"the schemas the migrating role bridges to"
						)
						c.note(reach)
					})
				),
		oracle: {
			kind: "specification",
			name: "packages/run's AdminHistory.ownerForeign: the migrating role owns nothing outside the installations it migrates"
		},
		box: "root Shop's internals beside schema Other and its table, each owned by the migrating role, its owner's member or another role",
		kept: [],
		kills: [
			{
				file: "compiler/test/lower/golden/boundary/admin.Shop.g.ts",
				original:
					"__ns.nspowner, 'MEMBER') AND __ns.nspname NOT IN (E'__grizzle__Shop', E'Shop') AND NOT pg_catalog.starts_with(__ns.nspname, 'pg_') AND __ns.nspname <> 'information_schema' AND __ns.nspname <> 'public' AND NOT EXISTS (SELECT FROM pg_catalog.pg_extension AS __e WHERE __e.extnamespace = __ns.oid) AND NOT EXISTS (SELECT FROM pg_catalog.pg_depend AS __d WHERE __d.classid = 2615 AND __d.objid = __ns.oid AND __d.deptype IN ('e')) UNION SELECT __ns.nspname FROM pg_catalog.pg_class AS __c JOIN pg_catalog.pg_namespace AS __ns ON __ns.oid = __c.relnamespace WHERE pg_catalog.pg_has_role(CURRENT_USER, __c.relowner, 'MEMBER')",
				replacement:
					"__ns.nspowner, 'USAGE') AND __ns.nspname NOT IN (E'__grizzle__Shop', E'Shop') AND NOT pg_catalog.starts_with(__ns.nspname, 'pg_') AND __ns.nspname <> 'information_schema' AND __ns.nspname <> 'public' AND NOT EXISTS (SELECT FROM pg_catalog.pg_extension AS __e WHERE __e.extnamespace = __ns.oid) AND NOT EXISTS (SELECT FROM pg_catalog.pg_depend AS __d WHERE __d.classid = 2615 AND __d.objid = __ns.oid AND __d.deptype IN ('e')) UNION SELECT __ns.nspname FROM pg_catalog.pg_class AS __c JOIN pg_catalog.pg_namespace AS __ns ON __ns.oid = __c.relnamespace WHERE pg_catalog.pg_has_role(CURRENT_USER, __c.relowner, 'USAGE')",
				why: "A fence asking privilege, not membership, of a schema's owner and of its tables' owners admits a role that is a NOINHERIT member of the other installation's owner."
			}
		]
	}
)
