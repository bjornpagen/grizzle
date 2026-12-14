/**
 * Two installations in one PostgreSQL 19 database read nothing of one another (docs/schema.md "One installation reads no
 * other"): after both are migrated, no role either installs (its login, its role and the function owner its declared
 * functions run as) holds any privilege on a table, a view, a function or a schema of the other, and PUBLIC holds none
 * on either's; and a program written over one, compiled against the other, is refused as CrossInstallation naming both,
 * before any SQL.
 *
 * A case installs Home and Away, each a root of a relation Item, one declared function, peek, a role reading Item and
 * a login holding it, Away a relation of its own beside them (so neither root is a level of the other by content), into
 * one fresh database, then judges the direction its draw names: Home's roles on Away's
 * objects, or Away's on Home's.
 *
 * Oracle (specification): PostgreSQL's own privilege functions (has_table_privilege, has_function_privilege,
 * has_schema_privilege) for each role of the reader over each object of the other, and the ACLs of every object
 * (aclexplode, PostgreSQL's default where none was set) for PUBLIC.
 *
 * Box, exhausted: the two directions.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { quoteString } from "#compiler/core/text.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { fn, login, relation, role, schema } from "#compiler/public/schema.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"
import { type Installed, installedSchemas, type Version } from "#test/support/install-migrate.ts"
import { installFirst } from "#test/support/pg/closed/codes.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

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

/** Away's relation of its own, so neither installation's root is a level of the other's by content. */
const Note = relation("Note", { id: int4 }, ["id"])

/** An installation under `name`: Item and peek, `own` beside them, a role reading Item, and the login `desk` holding
 * it. */
const versionOf = (own: ReadonlyArray<typeof Note>) => (name: string) => {
	const base = schema(name, [Item, peek, ...own], [])
	const reader = role(base, "reader", { Item }, { writes: {}, contexts: [], scope: {} })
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
						assert.ok(
							definer.length === 1 &&
								String(definer[0]?.[0]) !== reading.m.ambientOwner.credentials.role,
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
						const program = queryOver(read.first.base).rule((r: RuleValue) => {
							const { id } = varsOver(Item, "item")
							return r.match(Item, { id }).find({ id })
						})
						const compiled = compileTemplate(program, reading.first.base, testCompile)
						assert.ok(
							!compiled.ok,
							`${direction}: a program of the other compiled against the reader is refused`
						)
						const reason = compiled.error.reason
						assert.ok(
							reason._tag === "CrossInstallation",
							`${direction}: ${compiled.error.message}`
						)
						assert.deepEqual(
							[reason.installation, reason.read],
							[
								reading.m.declared,
								{ kind: "installation", installation: read.m.declared, by: "workload" }
							],
							`${direction}: refused naming both installations`
						)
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
					file: "packages/engine/src/schema/level.ts",
					original: "\tif (reader !== undefined && read !== undefined) {\n",
					replacement: "\tif (false) {\n",
					why: "A program of one installation compiled against another refused as a level the reader lacks, naming neither installation."
				}
			]
		}
	)
