/** What stage-ddl.test.ts reads: its draws, the login and roles a case runs as, and its reads of a stage. */

import { array, element, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect } from "effect"
import pgDriver from "pg"
import { controlTexts } from "#adapter/wire/batch.ts"
import { connectSession } from "#adapter/wire/session.ts"
import { type CopyRows, columnSend, copyRows, measuredArray } from "#compiler/codec/binary.ts"
import { carrierSpecOf } from "#compiler/codec/scalar.ts"
import { type ClusterRole, roleInSpace } from "#compiler/core/identity.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { servedSession } from "#compiler/plan/common.ts"
import { fenceQuery } from "#compiler/plan/migration.ts"
import { parseValue } from "#compiler/scalar/values/identity.ts"
import type { Collation, LockTable, Stage, StageTexts } from "#compiler/sql/ast.ts"
import { types } from "#compiler/sql/build.ts"
import { stageTexts } from "#compiler/sql/emit.ts"
import { printObjectName, stageColumn, stageOrdinal } from "#compiler/sql/print.ts"
import { binaryCases, type BinaryLabel } from "#test/pg/codec/binary.fixtures.ts"
import { succeeded } from "#test/support/assert.ts"
import { clusterConnection, parsedConnection } from "#test/support/pg.ts"
import { kindRosterCodes } from "#test/support/pg/codec/scalar.fixtures.ts"
import type { Credentials } from "#test/support/substrate/session.ts"
import { freshSchema, Substrate, underDatabaseLock } from "#test/support/substrate/substrate.ts"

/**
 * A column a case's stage may hold: its type as the stage states it, the scalar its COPY sends, and the collations it
 * may state (a text's: the type's default, C and C.UTF-8; every other type's default alone).
 */
interface ColumnKind {
	readonly label: ColumnLabel
	readonly type: TypeRef
	/** The type's catalog name, as to_regtype reads it, and the typmod the column holds (-1 for none; a numeric's
	 * ((precision << 16) | scale) + VARHDRSZ, utils/adt/numeric.c make_numeric_typmod). */
	readonly regtype: string
	readonly typmod: number
	readonly collations: Arr.NonEmptyReadonlyArray<Collation | "default">
}

/** The binary cases a stage's columns are drawn from. */
export type ColumnLabel = "int4" | "int8" | "numeric(7,2)" | "bool" | "text"

/** How many entered roles a case's grant names. */
export type Listed = 1 | 2 | 3

const cUtf8: Collation = { schema: "pg_catalog", name: "pg_c_utf8" }

const columnKinds: Arr.NonEmptyReadonlyArray<ColumnKind> = [
	{ label: "int4", type: types.integer, regtype: "integer", typmod: -1, collations: ["default"] },
	{ label: "int8", type: types.bigint, regtype: "bigint", typmod: -1, collations: ["default"] },
	{
		label: "numeric(7,2)",
		type: { kind: "builtin", name: "numeric", precision: 7, scale: 2, array: false },
		regtype: "numeric",
		typmod: ((7 << 16) | 2) + 4,
		collations: ["default"]
	},
	{ label: "bool", type: types.boolean, regtype: "boolean", typmod: -1, collations: ["default"] },
	{
		label: "text",
		type: types.text,
		regtype: "text",
		typmod: -1,
		collations: ["default", cUtf8]
	}
]

/** One drawn column: its kind, the collation it states, and its values, one per row. */
interface DrawnColumn {
	readonly kind: ColumnKind
	readonly collation: Collation | "default"
	readonly values: ReadonlyArray<unknown>
}

/** A drawn case: its stage's columns, its rows, and how many entered roles the grant names (one more is left out). */
interface DrawnStage {
	readonly rows: number
	readonly columns: ReadonlyArray<DrawnColumn>
	readonly listed: Listed
}

const scalarOf = (
	label: BinaryLabel
): { readonly type: ScalarType; readonly values: Gen<unknown> } => {
	const found = Arr.findFirst(binaryCases, (c) => c.label === label)
	if (found._tag === "None") {
		throw new Error(`no binary case ${label}`)
	}
	return found.value
}

/** A stage of none to four columns, each of a kind and one of its collations, of none to a few hundred rows, granted
 * to one to three entered roles. */
export const stageCaseGen: Gen<DrawnStage> = (source) => {
	const rows = source.draw(int(0, 300))
	const kinds = source.draw(array(element(columnKinds), { min: 0, max: 4 }))
	const columns = Arr.map(kinds, (kind): DrawnColumn => ({
		kind,
		collation: source.draw(element(kind.collations)),
		values: source.draw(array(scalarOf(kind.label).values, { min: rows, max: rows }))
	}))
	return { rows, columns, listed: source.draw(element<Listed>([1, 2, 3])) }
}

/** The Stage a drawn case states, under `name`. */
export const stageOfCase = (name: string, drawn: DrawnStage): Stage => ({
	name,
	columns: Arr.map(drawn.columns, (c) => ({
		type: c.kind.type,
		collation: c.collation,
		check: { kind: "base" }
	}))
})

/** The drawn rows as the stage's COPY streams them, ordinal first. */
export const copiedRowsOf = (drawn: DrawnStage): CopyRows =>
	succeeded(
		copyRows(
			"Case",
			drawn.rows,
			Arr.map(drawn.columns, (c) => {
				const scalar = scalarOf(c.kind.label).type
				const spec = carrierSpecOf(scalar, kindRosterCodes)
				return measuredArray(
					columnSend(scalar, kindRosterCodes),
					"Case",
					Arr.map(c.values, (v) => succeeded(parseValue(spec, v)))
				).column
			})
		)
	)

/**
 * What a case runs as: a login with CONNECT and TEMPORARY on the database, as migrate's sign-in grants it (sql/catalog.ts
 * signInBlock), PUBLIC's TEMPORARY revoked as the sign-in revokes it; `roles`, each granted to the login WITH INHERIT
 * FALSE, SET TRUE, as an installation grants its login its roles, the first `listed` the stage's grant names, the last
 * one it leaves out; and the ledger's fence (deploy/ledger/ledger.ts fenceQuery) over a table of the ledger's name the
 * login holds SELECT on, as every login holds it on its installation's ledger.
 */
interface StageRun {
	readonly login: Credentials
	readonly listed: Arr.NonEmptyReadonlyArray<ClusterRole>
	readonly unlisted: ClusterRole
	readonly fence: LockTable
	readonly ledger: string
}

/** The names of a case's entered roles, letter words as a substrate role's are. */
const roleNames = ["alpha", "beta", "gamma", "delta"] as const

export const stageRun = (listed: Listed) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const schema = yield* s.schema(freshSchema)
		const login = yield* s.role(schema, "login")
		const roles = yield* Effect.forEach(roleNames.slice(0, listed + 1), (name) =>
			s.role(schema, name)
		)
		for (const role of roles) {
			yield* s.admin.query(
				`GRANT ${quoteIdent(role.role)} TO ${quoteIdent(login.role)} WITH INHERIT FALSE, SET TRUE`,
				[]
			)
		}
		const database = quoteIdent(s.database)
		yield* s.admin.query(
			underDatabaseLock(`REVOKE TEMPORARY ON DATABASE ${database} FROM PUBLIC`),
			[]
		)
		yield* s.admin.query(
			underDatabaseLock(
				`GRANT CONNECT, TEMPORARY ON DATABASE ${database} TO ${quoteIdent(login.role)}`
			),
			[]
		)
		const fence = fenceQuery(schema)
		const [table] = fence.tables
		const ledger = printObjectName(table)
		yield* s.admin.query(`CREATE TABLE ${ledger} (folder pg_catalog.text)`, [])
		yield* s.admin.query(
			`GRANT USAGE ON SCHEMA ${quoteIdent(schema)} TO ${quoteIdent(login.role)}`,
			[]
		)
		yield* s.admin.query(`GRANT SELECT ON ${ledger} TO ${quoteIdent(login.role)}`, [])
		const cluster = Arr.map(roles, (r) => succeeded(roleInSpace({ kind: "stems" }, r.role)))
		const [first, ...rest] = cluster
		if (first === undefined) {
			throw new Error("a stage run of no role")
		}
		const run: StageRun = {
			login,
			listed: [first, ...rest.slice(0, listed - 1)],
			unlisted: cluster[listed] ?? first,
			fence,
			ledger
		}
		return run
	})

/** The stage's texts as a case's login runs them (sql/emit.ts stageTexts). */
export const textsOf = (stage: Stage, run: StageRun): StageTexts =>
	stageTexts(stage, run.listed, run.fence)

/** A session of the case's login, closed with the scope. */
export const loginSession = (login: Credentials) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		return yield* Effect.orDie(
			connectSession({
				...parsedConnection(
					{ ...clusterConnection(s.cluster, s.database, login.password), driver: pgDriver },
					login.role
				),
				controls: controlTexts(servedSession)
			})
		)
	})

/** SET LOCAL ROLE to `role`. */
export const enter = (role: string): string => `SET LOCAL ROLE ${quoteIdent(role)}`

/** The stage `name` in the session's temporary schema. */
export const stageName = (name: string): string => `pg_temp.${quoteIdent(name)}`

/**
 * The stage's columns as the catalog holds them, each `name type typmod collation` by oid, ordinal first, then the
 * same as the Stage states them, each type and collation resolved by PostgreSQL from its catalog name, never from the
 * printed text: the two reads of one SELECT.
 */
export const columnsRead = (name: string, drawn: DrawnStage): string => {
	const stated = Arr.join(
		[
			`SELECT ${quoteString(stageOrdinal)} AS n, 'integer'::pg_catalog.regtype::pg_catalog.oid AS t, -1 AS m, 0::pg_catalog.oid AS c, 0 AS i`,
			...Arr.map(drawn.columns, (c, i) => {
				const type = `${quoteString(c.kind.regtype)}::pg_catalog.regtype::pg_catalog.oid`
				const collation =
					c.collation === "default"
						? `(SELECT y.typcollation FROM pg_catalog.pg_type AS y WHERE y.oid = ${type})`
						: `${quoteString(printObjectName(c.collation))}::pg_catalog.regcollation::pg_catalog.oid`
				return `SELECT ${quoteString(stageColumn(i))}, ${type}, ${String(c.kind.typmod)}, ${collation}, ${String(i + 1)}`
			})
		],
		" UNION ALL "
	)
	return `SELECT (SELECT pg_catalog.string_agg(a.attname || ' ' || a.atttypid || ' ' || a.atttypmod || ' ' || a.attcollation, ', ' ORDER BY a.attnum) FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = ${quoteString(stageName(name))}::pg_catalog.regclass AND a.attnum > 0 AND NOT a.attisdropped), (SELECT pg_catalog.string_agg(s.n || ' ' || s.t || ' ' || s.m || ' ' || s.c, ', ' ORDER BY s.i) FROM (${stated}) AS s)`
}

/**
 * The stage's table as the catalog holds it: its persistence, whether its schema is the session's own temporary one,
 * whether its owner is the session's user, and each grant on it beyond its owner's, `role privilege`, in order.
 */
export const tableRead = (name: string): string =>
	`SELECT c.relpersistence::pg_catalog.text, (c.relnamespace = pg_catalog.pg_my_temp_schema())::pg_catalog.text, (c.relowner = SESSION_USER::pg_catalog.regrole)::pg_catalog.text, coalesce((SELECT pg_catalog.string_agg(pg_catalog.pg_get_userbyid(x.grantee)::pg_catalog.text || ' ' || x.privilege_type, ', ' ORDER BY pg_catalog.pg_get_userbyid(x.grantee)::pg_catalog.text, x.privilege_type) FROM pg_catalog.aclexplode(c.relacl) AS x WHERE x.grantee <> c.relowner), '') FROM pg_catalog.pg_class AS c WHERE c.oid = ${quoteString(stageName(name))}::pg_catalog.regclass`

/** The grants a stage's table holds beyond its owner's, as tableRead reads them: INSERT and SELECT to each listed role. */
export const grantsOf = (listed: ReadonlyArray<string>): string =>
	Arr.join(
		Arr.flatMap(
			[...listed].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
			(r) => [`${r} INSERT`, `${r} SELECT`]
		),
		", "
	)
