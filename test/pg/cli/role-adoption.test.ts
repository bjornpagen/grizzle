/**
 * A role is the cluster's, so it outlives the database its installation was in. Through the public command line on
 * stock PostgreSQL 19, with two databases of one cluster member: `grizzle migrate` into a database that holds no
 * history of the installation drops the installation's roles nothing holds and its folders create them again, so no
 * attribute, password, setting, connection limit or membership of a role that stood before survives; and a role
 * anything holds (another database's installation, an object in or a privilege on another database, a member outside
 * the installation, a role outside it that it is a member of) is refused by name before any statement (GZ0935), no
 * role dropped. No case drops a role itself: each installs over what the case before it left standing.
 *
 * It runs the engine the Idris gate built in the checkout (compiler/build/exec/grizzle-compile), a build output no
 * checkout copy a mutant runs in holds, so it states no kill.
 *
 * Oracle: PostgreSQL 19.0's own pg_authid, pg_auth_members and pg_shdepend.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import { standingRolesQuery } from "#cli/apply.ts"
import {
	asSuperuser,
	client,
	grizzle,
	query,
	type Runner,
	rows
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the role-adoption test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "role-adoption",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** A schema module of the installation `root`: one relation, one read of it, one principal, one login role. */
const schemaOf = (root: string): string =>
	Arr.join(
		[
			`import * as g from "@bjornpagen/grizzle/schema"`,
			`const Guest = g.relation("Guest", { id: g.int8, room: g.int8 }, (row) => [row.id])`,
			`export const ${root} = g.schema("${root}", [Guest], [])`,
			`export const guests = g.query("guests", ${root}).rule((r) => { const { guest } = r.vars({ guest: Guest }); return r.atom(Guest, { id: guest.id, room: guest.room }).project({ id: guest.id, room: guest.room }) }).orderBy((row) => [g.asc(row.id)]).take(10)`,
			`export const desk = g.principal("desk", ${root}, [], [guests], [], [], [], [g.policy(Guest, g.allTuples)], [], [])`,
			`export const front = g.loginRole("front", ${root}, [desk], 6, 10000)`
		],
		"\n"
	)

const configOf = (installer: "bootstrapSuperuser" | "managedAdministrator"): string =>
	`export default { modules: ["lodging.schema.ts"], planAdvice: "off", installer: "${installer}", retirements: [] }\n`

/** The project of `root` in a fresh directory of the scope, drafted and generated. */
const projectOf = Effect.fn("projectOf")(function* (
	checkoutRoot: string,
	root: string,
	installer: "bootstrapSuperuser" | "managedAdministrator",
	member: PgMember,
	database: string
) {
	const fs = yield* FileSystem.FileSystem
	const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-role-adoption-" })
	yield* fs.writeFileString(`${dir}/lodging.schema.ts`, schemaOf(root))
	yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configOf(installer))
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
	for (const argv of [
		["migrate", "new", "grizzle.config.ts", "init"],
		["generate", "grizzle.config.ts"]
	]) {
		const ran = yield* grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
		assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`)
	}
	return dir
})

/** A second database of the member beside `database`, dropped with the scope. */
const besideOf = (member: PgMember, database: string, suffix: string) => {
	const name = `${database}_${suffix}`
	return Effect.as(
		Effect.acquireRelease(rows(member, database, `CREATE DATABASE "${name}"`), () =>
			rows(member, database, `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`).pipe(
				Effect.exit,
				Effect.asVoid
			)
		),
		name
	)
}

/** The roles of `root` that stand in the cluster. */
const rolesWhere = (root: string): string =>
	`r.rolname IN ('${root}__internals', 'r__${root}__desk', 'w__${root}__desk', 'l__${root}__front')`

/** Each role of `root`: its name and its identity in the cluster. */
const identities = (member: PgMember, database: string, root: string) =>
	rows(
		member,
		database,
		`SELECT r.rolname, r.oid FROM pg_catalog.pg_authid AS r WHERE ${rolesWhere(root)} ORDER BY 1`
	)

/** Each role of `root`: everything a role holds of its own but its identity, and its memberships by name. */
const standings = (member: PgMember, database: string, root: string) =>
	rows(
		member,
		database,
		`SELECT r.rolname, r.rolsuper, r.rolinherit, r.rolcreaterole, r.rolcreatedb, r.rolcanlogin, r.rolreplication, r.rolbypassrls, r.rolconnlimit, r.rolpassword IS NULL, r.rolvaliduntil IS NULL,
  coalesce((SELECT string_agg(s.setconfig::text, ',' ORDER BY s.setdatabase) FROM pg_catalog.pg_db_role_setting AS s WHERE s.setrole = r.oid), ''),
  coalesce((SELECT string_agg(pg_catalog.pg_get_userbyid(m.roleid) || ':' || m.admin_option || m.inherit_option || m.set_option, ',' ORDER BY 1) FROM pg_catalog.pg_auth_members AS m WHERE m.member = r.oid), ''),
  coalesce((SELECT string_agg(pg_catalog.pg_get_userbyid(m.member) || ':' || m.admin_option || m.inherit_option || m.set_option, ',' ORDER BY 1) FROM pg_catalog.pg_auth_members AS m WHERE m.roleid = r.oid), '')
FROM pg_catalog.pg_authid AS r WHERE ${rolesWhere(root)} ORDER BY 1`
	)

/** The installer of a case: the cluster's superuser, or a managed administrator of the case's databases. */
type Installer = "bootstrapSuperuser" | "managedAdministrator"

const administratorOf = (database: string): string => `${database}__administrator`

/**
 * The runner of `installer`. A managed administrator is made for the scope with its standing on each database, and
 * the superuser hands it the roles of `root` an earlier case's administrator left standing, taking them from that
 * administrator where a killed case left it: it drops only a role it administers and no other role is a member of.
 */
const runnerOf = (
	installer: Installer,
	member: PgMember,
	database: string,
	databases: ReadonlyArray<string>,
	root: string
) => {
	if (installer === "bootstrapSuperuser") {
		return Effect.succeed(asSuperuser)
	}
	const role = administratorOf(database)
	const q = (sql: string) => rows(member, database, sql)
	const made = Effect.gen(function* () {
		yield* q(`CREATE ROLE "${role}" LOGIN NOSUPERUSER CREATEROLE PASSWORD 'installer'`)
		for (const d of databases) {
			yield* q(`GRANT CREATE, CONNECT ON DATABASE "${d}" TO "${role}" WITH GRANT OPTION`)
		}
		const handed = yield* q(
			`SELECT pg_catalog.format('GRANT %I TO %I WITH ADMIN OPTION', r.rolname, '${role}') FROM pg_catalog.pg_roles AS r WHERE ${rolesWhere(root)}`
		)
		yield* Effect.forEach(handed, q, { discard: true })
		const stale = yield* q(
			`SELECT DISTINCT pg_catalog.quote_ident(pg_catalog.pg_get_userbyid(m.member)) FROM pg_catalog.pg_roles AS r JOIN pg_catalog.pg_auth_members AS m ON m.roleid = r.oid WHERE ${rolesWhere(root)} AND pg_catalog.pg_get_userbyid(m.member) LIKE '%\\_\\_administrator' AND pg_catalog.pg_get_userbyid(m.member) <> '${role}'`
		)
		const taken = Arr.flatMap(stale, (left) => [`DROP OWNED BY ${left}`, `DROP ROLE ${left}`])
		yield* Effect.forEach(taken, q, { discard: true })
	})
	const runner: Runner = { kind: "installer", role, password: "installer" }
	return Effect.as(
		Effect.acquireRelease(made, () =>
			Effect.forEach(
				[
					`REVOKE ALL ON DATABASE "${database}" FROM "${role}" CASCADE`,
					`DROP OWNED BY "${role}"`,
					`DROP ROLE "${role}"`
				],
				q,
				{ discard: true }
			).pipe(Effect.exit, Effect.asVoid)
		),
		runner
	)
}

const migrateArgv = ["migrate", "grizzle.config.ts", "--lock-wait", "2"] as const

/** What a superuser does to the orphaned roles before the installation is installed again. */
const perturbed = (root: string): ReadonlyArray<string> => [
	`ALTER ROLE "l__${root}__front" SUPERUSER CREATEDB CREATEROLE REPLICATION BYPASSRLS INHERIT CONNECTION LIMIT 99 PASSWORD 'left' VALID UNTIL '2031-01-01'`,
	`ALTER ROLE "l__${root}__front" SET work_mem = '1MB'`,
	`ALTER ROLE "${root}__internals" LOGIN SUPERUSER PASSWORD 'left'`,
	`ALTER ROLE "r__${root}__desk" LOGIN INHERIT`,
	`GRANT "${root}__internals" TO "l__${root}__front" WITH ADMIN TRUE, INHERIT TRUE, SET TRUE`,
	`GRANT "w__${root}__desk" TO "r__${root}__desk"`
]

/**
 * An installation whose database was dropped beneath it is installed again in another database of the cluster, and
 * every role is created again: a new identity, and exactly the standing its first install gave it, whatever was done
 * to the role left standing.
 */
export const anOrphanedInstallationIsInstalledAgainWithEveryRoleCreatedAgain = property.exhaust(
	finite((source) =>
		source.draw(element<Installer>(["bootstrapSuperuser", "managedAdministrator"]))
	),
	{
		needs: { fresh: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ fresh, checkout }) =>
			(installer) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const db = yield* fresh
						const root = installer === "bootstrapSuperuser" ? "LodgingLeft" : "LodgingManaged"
						const first = yield* besideOf(db.member, db.name, "first")
						const runner = yield* runnerOf(installer, db.member, db.name, [db.name, first], root)
						const dir = yield* projectOf(checkoutRoot, root, installer, db.member, db.name)
						const installedFirst = yield* grizzle(
							checkoutRoot,
							dir,
							migrateArgv,
							db.member,
							first,
							runner
						)
						assert.deepEqual(
							[installedFirst.status, ...installedFirst.lines],
							[0, `migrations/${root}/1_init applied`],
							"the first database's install, over whatever roles the case before left"
						)
						const stood = yield* standings(db.member, db.name, root)
						const were = yield* identities(db.member, db.name, root)
						assert.equal(were.length, 4, "the installation's four roles stand")
						yield* rows(db.member, db.name, `DROP DATABASE "${first}" WITH (FORCE)`)
						if (installer === "bootstrapSuperuser") {
							yield* Effect.forEach(perturbed(root), (sql) => rows(db.member, db.name, sql), {
								discard: true
							})
						}
						const again = yield* grizzle(checkoutRoot, dir, migrateArgv, db.member, db.name, runner)
						assert.deepEqual(
							[again.status, ...again.lines],
							[0, `migrations/${root}/1_init applied`],
							"the installation is installed again where its roles stood orphaned"
						)
						assert.deepEqual(
							yield* standings(db.member, db.name, root),
							stood,
							"each role stands exactly as its first install made it"
						)
						const are = yield* identities(db.member, db.name, root)
						assert.deepEqual(
							Arr.filter(are, (role) => Arr.contains(were, role)),
							[],
							"every role was created again"
						)
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "PostgreSQL 19.0's pg_authid and pg_auth_members"
		},
		box: "one installation migrated into a database, the database dropped, its roles altered by a superuser, and migrated into another database of the member, by a superuser and by a managed administrator",
		kept: [],
		kills: []
	}
)

/** What holds a role of the installation when it is migrated into a second database. */
type Held = "installed" | "owner" | "privilege" | "member" | "memberOf"

const heldRoots: Readonly<Record<Held, string>> = {
	installed: "LodgingLive",
	owner: "LodgingOwner",
	privilege: "LodgingGrant",
	member: "LodgingMember",
	memberOf: "LodgingMemberOf"
}

/**
 * A role of the installation that anything holds refuses the installation's migrate into a second database, by name,
 * before any statement: no role is dropped or created, and the second database holds nothing of the installation.
 */
export const aHeldRoleIsRefusedByNameAndNoRoleIsDropped = property.exhaust(
	finite((source) =>
		source.draw(element<Held>(["installed", "owner", "privilege", "member", "memberOf"]))
	),
	{
		needs: { fresh: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ fresh, checkout }) =>
			(held) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const db = yield* fresh
						const root = heldRoots[held]
						const q = (sql: string) => rows(db.member, db.name, sql)
						const first = yield* besideOf(db.member, db.name, "first")
						const dir = yield* projectOf(
							checkoutRoot,
							root,
							"bootstrapSuperuser",
							db.member,
							db.name
						)
						const installedFirst = yield* grizzle(
							checkoutRoot,
							dir,
							migrateArgv,
							db.member,
							first,
							asSuperuser
						)
						assert.equal(
							installedFirst.status,
							0,
							`the first database's install: ${Arr.join(installedFirst.lines, "; ")}`
						)
						const stranger = `${db.name}__stranger`
						const strangerHolds = Effect.gen(function* () {
							yield* q(`DROP DATABASE "${first}" WITH (FORCE)`)
							const other = yield* besideOf(db.member, db.name, "other")
							yield* Effect.acquireRelease(q(`CREATE ROLE "${stranger}"`), () =>
								q(`DROP ROLE "${stranger}"`).pipe(Effect.exit, Effect.asVoid)
							)
							if (held === "owner") {
								yield* rows(db.member, other, "CREATE TABLE public.kept ()")
								yield* rows(db.member, other, `ALTER TABLE public.kept OWNER TO "r__${root}__desk"`)
								return other
							}
							if (held === "privilege") {
								yield* q(`GRANT CONNECT ON DATABASE "${other}" TO "l__${root}__front"`)
								return other
							}
							if (held === "member") {
								yield* q(`GRANT "w__${root}__desk" TO "${stranger}"`)
								return stranger
							}
							yield* q(`GRANT "${stranger}" TO "${root}__internals"`)
							return stranger
						})
						const holder = held === "installed" ? first : yield* strangerHolds
						const stood = yield* standings(db.member, db.name, root)
						const were = yield* identities(db.member, db.name, root)
						assert.equal(were.length, 4, "the installation's four roles stand")
						const refused = yield* grizzle(
							checkoutRoot,
							dir,
							migrateArgv,
							db.member,
							db.name,
							asSuperuser
						)
						assert.equal(refused.status, 1, `the migrate: ${Arr.join(refused.lines, "; ")}`)
						assert.ok(
							Arr.isReadonlyArrayNonEmpty(refused.lines) &&
								Arr.every(
									refused.lines,
									(line) =>
										Str.startsWith(`${root} GZ0935 `)(line) &&
										Str.includes(`${root}__`)(line) &&
										Str.includes(holder)(line)
								),
							`every line names GZ0935, a role and its holder ${holder}: ${Arr.join(refused.lines, "; ")}`
						)
						assert.deepEqual(
							yield* identities(db.member, db.name, root),
							were,
							"no role was dropped"
						)
						assert.deepEqual(
							yield* standings(db.member, db.name, root),
							stood,
							"no role was altered"
						)
						assert.deepEqual(
							yield* q(
								`SELECT nspname FROM pg_catalog.pg_namespace WHERE nspname IN ('${root}', '__grizzle__${root}')`
							),
							[],
							"the second database holds nothing of the installation"
						)
						if (held === "member" || held === "memberOf") {
							yield* q(
								held === "member"
									? `REVOKE "w__${root}__desk" FROM "${stranger}"`
									: `REVOKE "${stranger}" FROM "${root}__internals"`
							)
						}
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "PostgreSQL 19.0's pg_authid, pg_auth_members and pg_shdepend"
		},
		box: "one installation migrated into a second database of the member while a role of it is held: by its live installation in the first, by an object it owns or a privilege it holds in another database, by a member outside the installation, by a role outside it that it is a member of",
		kept: [],
		kills: []
	}
)

/** Whether a plan, as EXPLAIN's JSON text states it, reads a relation without an index condition on it. */
const scansWithoutCondition = (plan: string): boolean =>
	Str.includes('"Node Type": "Seq Scan"')(plan) ||
	Str.includes('"Node Type": "Bitmap Heap Scan"')(plan)

/**
 * The read that decides which roles are orphaned costs each role a constant number of index probes: with sequential
 * scans disabled PostgreSQL plans it with none and no disabled node, so every catalog it reads (pg_authid,
 * pg_shdepend, pg_auth_members, pg_database) is reached by an index, and what else the cluster holds adds no row to it.
 */
export const theOrphanReadProbesEachRoleByIndex = property.exhaust(
	finite((source) => source.draw(element(["the read over four role names"]))),
	{
		needs: { fresh: Database.fresh(empty) },
		situations: [],
		check:
			({ fresh }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const db = yield* fresh
						const c = yield* client(db.member, db.name)
						yield* query(c, "SET enable_seqscan = off")
						yield* query(c, "SET enable_bitmapscan = off")
						const read = Str.replaceAll("$1", `'{a__B__c,d__B__e,B__f,B__g}'`)(standingRolesQuery)
						const plan = Arr.join(yield* query(c, `EXPLAIN (FORMAT JSON, COSTS OFF) ${read}`), "\n")
						return plan
					})
				).pipe(
					Effect.map((plan) => {
						assert.ok(Str.includes('"Index Cond"')(plan), `the plan probes by index: ${plan}`)
						assert.ok(!scansWithoutCondition(plan), `no relation is scanned whole: ${plan}`)
						assert.ok(!Str.includes('"Disabled": true')(plan), `no node is a disabled one: ${plan}`)
					})
				),
		oracle: { kind: "second-implementation", name: "PostgreSQL 19.0's planner" },
		box: "the orphan read's plan with sequential and bitmap scans disabled",
		kept: [],
		kills: []
	}
)
