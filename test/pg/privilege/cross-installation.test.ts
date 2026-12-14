/**
 * Two installations in one PostgreSQL 19 database read nothing of one another, the v1 ban on reads across installations
 * (core/errors.ts CrossInstallation): after both are migrated, no role either installs (its login, its role and the
 * function owner its declared functions run as) holds any privilege on a table, a view, a function or a schema of the
 * other, and PUBLIC holds none on either's; the reader's login, signed in, is refused every table and function of the
 * other by PostgreSQL (42501); and a configuration whose module for the reader's key lists the other's login is refused
 * by `grizzle generate`, the command that compiles the modules (migrate reads only the committed directory), as SchemaEntryRefused `uncompiled` of the reader's key, its reason
 * CrossInstallation naming both keys (`by` login), both installations standing as they were.
 *
 * A case installs Home and Away, each a root of a relation Item, one declared function, peek, a role reading Item and
 * a login holding it, Away a relation of its own beside them (so neither root is a level of the other by content), into
 * one fresh database, then judges the direction its draw names: Home's roles on Away's objects, or Away's on Home's.
 *
 * Oracle (specification): PostgreSQL's own privilege functions (has_table_privilege, has_function_privilege,
 * has_schema_privilege) for each role of the reader over each object of the other, the ACLs of every object
 * (aclexplode, PostgreSQL's default where none was set) for PUBLIC, and PostgreSQL's refusal of the signed-in login.
 *
 * Box, exhausted: the two directions.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { fn, login, relation, role, schema } from "#compiler/public/schema.ts"
import { defineConfig } from "#index.ts"
import { type Installed, installedSchemas, type Version } from "#test/support/install-migrate.ts"
import { noLockWaitArgs } from "#test/support/migrate/lock-wait.ts"
import {
	cliOver,
	configName,
	connectionOf,
	ownerOn,
	workspace
} from "#test/support/pg/cli/support.ts"
import { installFirst } from "#test/support/pg/closed/codes.fixtures.ts"
import { expectSqlstate } from "#test/support/substrate/expect.ts"
import { Substrate, baseSubstrate, roleSession } from "#test/support/substrate/substrate.ts"

const Item = relation("Item", { id: int4 }, ["id"])

/** A function of no argument whose body reads no relation: what makes the installation's function owner. */
const peek = fn("peek", {
	calls: [],
	args: {},
	returns: int8,
	volatility: "immutable",
	nullInput: "called",
	language: "sql",
	body: fn.body`SELECT 1::int8`
})

/** The top level's relation, read with Item across the installation's two levels. */
const Shelf = relation("Shelf", { id: int4 }, ["id"])

/** Away's relation of its own, so neither installation's root is a level of the other's by content. */
const Note = relation("Note", { id: int4 }, ["id"])

/** An installation under `name`: Item and peek, `own` beside them, a role reading Item, and the login `desk` holding
 * it. */
const versionOf = (own: ReadonlyArray<typeof Note>) => (name: string) => {
	const root = schema(name, [Item, peek, ...own], [])
	/** A level over the root, so one installation's role reads across its own levels. */
	const base = schema.extend([root], "shelf", [Shelf], [])
	const reader = role(base, "reader", { Item, Shelf }, { writes: {}, contexts: [], scope: {} })
	const desk = login(base, "desk", [reader], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: []
	})
	return { version: { schema: base, logins: [desk] } satisfies Version, base, reader, desk }
}

/** Which installation reads the other: the reader's roles are judged on the other's objects. */
const directions = ["Home reads Away", "Away reads Home"] as const
type Direction = (typeof directions)[number]

/** A list of texts as an SQL array of text constants. */
const textArray = (texts: ReadonlyArray<string>): string =>
	`ARRAY[${Arr.join(Arr.map(texts, quoteString), ", ")}]::text[]`

/** Every table, view, function and schema of `schemas` on which a role named in `roles`, or the owner of the declared
 * function peek of `own`, the role its body runs as, holds any privilege: `<role> <object>`. */
const heldAcross = (
	roles: ReadonlyArray<string>,
	own: ReadonlyArray<string>,
	schemas: ReadonlyArray<string>
) => {
	const other = textArray(schemas)
	const readers = `(SELECT r.oid FROM pg_catalog.pg_roles AS r WHERE r.rolname = ANY(${textArray(roles)}) UNION SELECT p.proowner FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname = ANY(${textArray(own)}) AND p.proname = 'peek')`
	return `SELECT h.who::regrole::text || ' ' || h.what FROM (
		SELECT a.oid AS who, c.oid::regclass::text AS what FROM ${readers} AS a(oid), pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
			WHERE n.nspname = ANY(${other}) AND c.relkind IN ('r', 'v', 'm', 'p', 'f')
			AND pg_catalog.has_table_privilege(a.oid, c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
		UNION ALL SELECT a.oid, p.oid::regprocedure::text FROM ${readers} AS a(oid), pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
			WHERE n.nspname = ANY(${other}) AND pg_catalog.has_function_privilege(a.oid, p.oid, 'EXECUTE')
		UNION ALL SELECT a.oid, n.nspname::text FROM ${readers} AS a(oid), pg_catalog.pg_namespace AS n
			WHERE n.nspname = ANY(${other}) AND pg_catalog.has_schema_privilege(a.oid, n.oid, 'USAGE, CREATE')
	) AS h ORDER BY 1`
}

/** Every table, view, function and schema of `schemas` whose ACL grants PUBLIC anything: `<object> <privilege>`. */
const publicOn = (schemas: ReadonlyArray<string>) => {
	const all = textArray(schemas)
	return `SELECT h.what || ' ' || h.privilege FROM (
		SELECT c.oid::regclass::text AS what, x.privilege_type AS privilege FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace,
			pg_catalog.aclexplode(coalesce(c.relacl, pg_catalog.acldefault('r', c.relowner))) AS x
			WHERE n.nspname = ANY(${all}) AND c.relkind IN ('r', 'v', 'm', 'p', 'f') AND x.grantee = 0
		UNION ALL SELECT p.oid::regprocedure::text, x.privilege_type FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace,
			pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) AS x
			WHERE n.nspname = ANY(${all}) AND x.grantee = 0
		UNION ALL SELECT n.nspname::text, x.privilege_type FROM pg_catalog.pg_namespace AS n,
			pg_catalog.aclexplode(coalesce(n.nspacl, pg_catalog.acldefault('n', n.nspowner))) AS x
			WHERE n.nspname = ANY(${all}) AND x.grantee = 0
	) AS h ORDER BY 1`
}

/** Every schema of `schemas` and every relation and function in them, `<kind> <OID> <name> <owner OID> <ACL>`, sorted:
 * what a refused command leaves as it stood. */
const standingOf = (schemas: ReadonlyArray<string>) => {
	const all = textArray(schemas)
	return `SELECT h.line FROM (
		SELECT 'schema ' || n.oid::text || ' ' || n.nspname || ' ' || n.nspowner::text || ' ' || coalesce(n.nspacl::text, '') AS line FROM pg_catalog.pg_namespace AS n WHERE n.nspname = ANY(${all})
		UNION ALL SELECT 'relation ' || c.oid::text || ' ' || c.relname || ' ' || c.relowner::text || ' ' || coalesce(c.relacl::text, '') FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname = ANY(${all})
		UNION ALL SELECT 'function ' || p.oid::text || ' ' || p.proname || ' ' || p.proowner::text || ' ' || coalesce(p.proacl::text, '') FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname = ANY(${all})
	) AS h ORDER BY 1`
}

/** The roles an installation makes for its login and role. */
const rolesOf = (
	m: Installed,
	built: ReturnType<ReturnType<typeof versionOf>>
): ReadonlyArray<string> => [m.as(built.desk).role, m.role(built.reader)]

/** Neither of two installations in one database holds a privilege on the other's objects, nor PUBLIC on either's; a
 * program of one compiled against the other is refused naming both. */
export const twoInstallationsInOneDatabaseHoldNoPrivilegeOnOneAnothersObjectsAndPublicHoldsNone =
	property.exhaust(
		finite((source) => source.draw(element(directions))),
		{
			needs: { substrate: Substrate.fresh(baseSubstrate) },
			situations: directions,
			check:
				({ substrate }, c: Case<Direction>) =>
				(direction) =>
					Effect.gen(function* () {
						c.note(direction)
						const home = yield* installFirst("home", versionOf([]))
						const away = yield* installFirst("away", versionOf([Note]))
						const s = yield* Substrate
						const [reading, read] = direction === "Home reads Away" ? [home, away] : [away, home]
						const readingSchemas = installedSchemas(reading.m.installation)
						const readSchemas = installedSchemas(read.m.installation)
						const definer = yield* s.superuserRead((rows) =>
							rows(
								`SELECT p.proowner::regrole::text FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname = ANY(${textArray(readingSchemas)}) AND p.proname = 'peek'`
							)
						)
						assert.equal(definer.length, 1, `${direction}: the reader holds one function peek`)
						assert.notEqual(
							definer[0]?.[0],
							reading.m.ambientOwner.credentials.role,
							`${direction}: the reader's declared function runs as its function owner, not the migration role that owns both installations`
						)
						const held = yield* s.superuserRead((rows) =>
							rows(heldAcross(rolesOf(reading.m, reading.first), readingSchemas, readSchemas))
						)
						assert.deepEqual(
							Arr.map(held, (row) => String(row[0])),
							[],
							`${direction}: no role of the reader holds a privilege on the other's objects`
						)
						const open = yield* s.superuserRead((rows) =>
							rows(publicOn([...readingSchemas, ...readSchemas]))
						)
						assert.deepEqual(
							Arr.map(open, (row) => String(row[0])),
							[],
							`${direction}: PUBLIC holds nothing on either installation's objects`
						)
						const tables = yield* s.superuserRead((rows) =>
							rows(
								`SELECT c.oid::regclass::text FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname = ANY(${textArray(readSchemas)}) AND c.relkind IN ('r', 'v', 'm', 'p') ORDER BY 1`
							)
						)
						const functions = yield* s.superuserRead((rows) =>
							rows(
								`SELECT p.oid::regprocedure::text FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname = ANY(${textArray(readSchemas)}) AND p.proname = 'peek'`
							)
						)
						assert.ok(
							tables.length > 0 && functions.length === 1,
							`${direction}: the other installation holds tables and its function peek`
						)
						const signedIn = yield* s.session({
							...roleSession(reading.m.as(reading.first.desk)),
							label: `${direction}: the reader's login`
						})
						const own = yield* signedIn.values("SELECT 1", [])
						assert.deepEqual(own, [[1]], `${direction}: the reader's login signs in`)
						/** Each actor the reader's login acts as: itself, and its role, taken on by SET ROLE as its sessions do. */
						const actors = ["", reading.m.role(reading.first.reader)]
						for (const actor of actors) {
							const as = actor === "" ? "the login" : `its role ${actor}`
							/** `statement` run as the actor, in a transaction rolled back. */
							const asActor = (statement: string) =>
								Effect.gen(function* () {
									yield* signedIn.values("BEGIN", [])
									if (actor !== "") {
										yield* signedIn.values(`SET LOCAL ROLE ${quoteIdent(actor)}`, [])
									}
									const ran = yield* Effect.result(signedIn.values(statement, []))
									yield* signedIn.values("ROLLBACK", [])
									return ran._tag === "Failure" ? yield* ran.failure : ran.success
								})
							for (const row of tables) {
								const table = String(row[0])
								for (const statement of [
									`SELECT 1 FROM ${table} LIMIT 0`,
									`COPY ${table} TO STDOUT`,
									`COPY (SELECT * FROM ${table}) TO STDOUT`,
									`COPY ${table} TO STDOUT (FORMAT binary)`,
									`COPY ${table} FROM STDIN`
								]) {
									yield* expectSqlstate(asActor(statement), "42501").pipe(
										Effect.mapError(
											(e) => new Error(`${direction}, ${as}: ${statement}: ${e.message}`)
										),
										Effect.orDie
									)
								}
							}
							yield* expectSqlstate(
								asActor(`SELECT ${Str.replace("()", "")(String(functions[0]?.[0]))}()`),
								"42501"
							).pipe(Effect.orDie)
						}
						/** Its own installation's levels read across, root and top, by its role: SELECT and COPY TO succeed. */
						const ownTables = yield* s.superuserRead((rows) =>
							rows(
								`SELECT c.oid::regclass::text, n.nspname::text FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
								WHERE n.nspname = ANY(${textArray(readingSchemas)}) AND c.relkind IN ('r', 'p', 'v', 'm')
								AND pg_catalog.has_any_column_privilege(${quoteString(reading.m.role(reading.first.reader))}::regrole, c.oid, 'SELECT')
								ORDER BY 1`
							)
						)
						const levelsRead = Arr.dedupe(Arr.map(ownTables, (row) => String(row[1])))
						assert.ok(
							Arr.some(ownTables, (row) => Str.endsWith("item")(String(row[0]))) &&
								Arr.some(ownTables, (row) => Str.endsWith("shelf")(String(row[0]))),
							`${direction}: the reader's role reads Item of the root level and Shelf of the top level: ${Arr.join(
								Arr.map(ownTables, (row) => String(row[0])),
								", "
							)}`
						)
						for (const row of ownTables) {
							const table = String(row[0])
							const read = yield* Effect.result(
								Effect.gen(function* () {
									yield* signedIn.values("BEGIN", [])
									yield* signedIn.values(
										`SET LOCAL ROLE ${quoteIdent(reading.m.role(reading.first.reader))}`,
										[]
									)
									const r = yield* Effect.result(
										signedIn.values(`SELECT 1 FROM ${table} LIMIT 0`, [])
									)
									yield* signedIn.values("ROLLBACK", [])
									return r._tag === "Failure" ? yield* r.failure : r.success
								})
							)
							assert.ok(
								read._tag === "Success",
								`${direction}: its own level's ${table} (${String(row[1])}) is read: ${read._tag === "Failure" ? String(read.failure) : ""}`
							)
						}
						assert.ok(
							levelsRead.length >= 1,
							`${direction}: levels read: ${Arr.join(levelsRead, ", ")}`
						)
						const before = yield* s.superuserRead((rows) =>
							rows(standingOf([...readingSchemas, ...readSchemas]))
						)
						const dir = yield* workspace("cross-installation")
						const config = defineConfig({
							installations: {
								[reading.m.key]: () =>
									Promise.resolve({ schema: reading.first.base, logins: [read.first.desk] }),
								[read.m.key]: () => Promise.resolve({ schema: read.first.base, logins: [] })
							},
							migrations: "migrations",
							rolePrefixBytes: 0,
							planAdvice: "pinned",
							connection: Effect.succeed(connectionOf(s.cluster, ownerOn(s.cluster, s.database)))
						})
						for (const command of ["generate"]) {
							const ran = yield* cliOver(dir, config, [
								command,
								configName,
								...noLockWaitArgs(command)
							])
							const report = ran.report
							assert.ok(
								report.outcome === "refused" && report.refusal._tag === "CliError",
								`${direction}: grizzle ${command} is refused by its configuration: ${ran.stdout}${ran.stderr}`
							)
							const entry = report.refusal.reason
							assert.ok(
								entry._tag === "SchemaEntryRefused" &&
									entry.key === reading.m.key &&
									entry.fault.kind === "uncompiled",
								`${direction}: grizzle ${command}: the reader's entry is refused uncompiled: ${report.refusal.message}`
							)
							const reason = entry.fault.error.reason
							assert.ok(
								reason._tag === "CrossInstallation",
								`${direction}: grizzle ${command}: ${report.refusal.message}`
							)
							assert.deepEqual(
								[reason.installation, reason.read],
								[reading.m.key, { kind: "installation", installation: read.m.key, by: "login" }],
								`${direction}: grizzle ${command}: refused naming both installations' keys`
							)
						}
						const after = yield* s.superuserRead((rows) =>
							rows(standingOf([...readingSchemas, ...readSchemas]))
						)
						assert.deepEqual(after, before, `${direction}: both installations stand as they were`)
					}).pipe(
						Effect.scoped,
						Effect.provideServiceEffect(
							Substrate,
							Effect.map(substrate, (taken) => taken.substrate)
						)
					),
			oracle: {
				kind: "specification",
				name: "PostgreSQL's has_*_privilege for each role of one installation over each object of the other, and every object's ACL for PUBLIC"
			},
			box: "the two directions between two installations migrated into one database",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/physical/ddl/definer.ts",
					original: '): Revoke => ({ kind: "revoke", privileges, on, from: [{ kind: "PUBLIC" }] })',
					replacement:
						'): Revoke => ({ kind: "revoke", privileges, on, from: [{ kind: "role", name: "pg_monitor" }] })',
					why: "PUBLIC keeps EXECUTE on every function and USAGE on every type an installation makes: any login of another installation runs its functions."
				},
				{
					file: "packages/grizzle/src/cli/installations.ts",
					original: "\t\tif (Option.isSome(crossed)) {\n",
					replacement: "\t\tif (Option.isSome(crossed) && false) {\n",
					why: "A login of the other installation listed in the reader's module is admitted: its roles are granted the other's tables, and no refusal names either key."
				}
			]
		}
	)
