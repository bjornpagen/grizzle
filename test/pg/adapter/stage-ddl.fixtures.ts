/** What stage-ddl.test.ts reads: its draws, the login and roles a case runs as, and its reads of a stage. */

import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { array, element, type Gen, int, oneOf } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect } from "effect"
import pgDriver from "pg"
import { controlTexts } from "#adapter/wire/batch.ts"
import { connectSession, type WireQuery } from "#adapter/wire/session.ts"
import { type CopyRows, columnSend, copyRows, measuredArray } from "#compiler/codec/binary.ts"
import { carrierSpecOf } from "#compiler/codec/scalar.ts"
import { type ClusterRole, roleInSpace } from "#compiler/core/identity.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import { codecOf as rosterCodecOf } from "#compiler/ir/codes.ts"
import { baseOf, type ScalarType } from "#compiler/ir/scalar.ts"
import { servedSession } from "#compiler/plan/common.ts"
import { fenceQuery } from "#compiler/plan/migration.ts"
import { plainType } from "#compiler/scalar/native.ts"
import { parseValue } from "#compiler/scalar/values/identity.ts"
import type {
	Collation,
	LockTable,
	StageCheck,
	StageCopy,
	StageKind,
	StageTexts,
	StageType
} from "#compiler/sql/ast.ts"
import { namedType } from "#compiler/sql/build.ts"
import { stageTexts } from "#compiler/sql/emit.ts"
import { printObjectName, stageColumn, stageDocument, stageOrdinal } from "#compiler/sql/print.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"
import { binaryCases, type BinaryLabel, columnArray } from "#test/pg/codec/binary.fixtures.ts"
import { succeeded } from "#test/support/assert.ts"
import { clusterConnection, parsedConnection } from "#test/support/pg.ts"
import { kindRosterCodes } from "#test/support/pg/codec/scalar.fixtures.ts"
import { testSql } from "#test/support/sql.ts"
import type { Credentials } from "#test/support/substrate/session.ts"
import { freshSchema, Substrate, underDatabaseLock } from "#test/support/substrate/substrate.ts"

/**
 * A column a case's stage may hold: its pg_catalog type as the stage states it, the scalar its COPY sends, and the
 * collations it may state (a text's: the type's default and C.UTF-8; every other type's default alone).
 */
interface ColumnKind {
	readonly label: ColumnLabel
	readonly type: StageType
	/** The type's catalog name, as to_regtype reads it, and the typmod the column holds (-1 for none; a numeric's
	 * ((precision << 16) | scale) + VARHDRSZ, utils/adt/numeric.c make_numeric_typmod). */
	readonly regtype: string
	readonly typmod: number
	readonly collations: Arr.NonEmptyReadonlyArray<Collation | "default">
}

/** The binary cases a stage's columns are drawn from. */
export type ColumnLabel = "int4" | "int8" | "numeric(7,2)" | "bool" | "text" | "set"

/** How many entered roles a case's grant names. */
export type Listed = 1 | 2 | 3

const cUtf8: Collation = { schema: "pg_catalog", name: "pg_c_utf8" }

/** The pg_catalog builtin `name`, as a stage column states it. */
const catalog = (name: "integer" | "bigint" | "boolean" | "text"): StageType => ({
	kind: "catalog",
	type: { kind: "builtin", name, array: false }
})

const int4Kind: ColumnKind = {
	label: "int4",
	type: catalog("integer"),
	regtype: "integer",
	typmod: -1,
	collations: ["default"]
}

const textKind: ColumnKind = {
	label: "text",
	type: catalog("text"),
	regtype: "text",
	typmod: -1,
	collations: ["default", cUtf8]
}

const columnKinds: Arr.NonEmptyReadonlyArray<ColumnKind> = [
	int4Kind,
	{
		label: "int8",
		type: catalog("bigint"),
		regtype: "bigint",
		typmod: -1,
		collations: ["default"]
	},
	{
		label: "numeric(7,2)",
		type: {
			kind: "catalog",
			type: { kind: "builtin", name: "numeric", precision: 7, scale: 2, array: false }
		},
		regtype: "numeric",
		typmod: ((7 << 16) | 2) + 4,
		collations: ["default"]
	},
	{
		label: "bool",
		type: catalog("boolean"),
		regtype: "boolean",
		typmod: -1,
		collations: ["default"]
	},
	textKind
]

/** One drawn column: its kind, the collation it states, and its values, one per row. */
interface DrawnColumn {
	readonly kind: ColumnKind
	readonly collation: Collation | "default"
	readonly values: ReadonlyArray<unknown>
}

/**
 * What a case's COPY admits its rows by (StageCheck), beyond its drawn columns: nothing; an int4 column cast to the
 * domain `positive` (CHECK (VALUE > 0)); an int4 and a text column, a variant's attributes, built back into the
 * composite `pair (a positive, b text)`; a set's bit(n) column cast to its roster's domain `kinds`, as an installation's
 * set column is; or a hundred and one int4 columns each cast to `positive`, past one num_nulls call's arguments
 * (PostgreSQL 19 FUNC_MAX_ARGS, 100). A breakable admission's rows all pass, or one row's last checked int4 is -1, which
 * the check refuses (23514).
 */
export type Admission =
	| "unchecked"
	| "a domain"
	| "a variant's row"
	| "a set"
	| "a hundred and one domains"

const scalarOf = (
	label: BinaryLabel
): { readonly type: ScalarType; readonly values: Gen<unknown> } => {
	const found = Arr.findFirst(binaryCases, (c) => c.label === label)
	if (found._tag === "None") {
		throw new Error(`no binary case ${label}`)
	}
	return found.value
}

/** The domain checks of a hundred and one columns: one past a num_nulls call's arguments (FUNC_MAX_ARGS, 100). */
const pastOneCall = 101

/** A set's column: bit(n), n the roster's width, as its domain `kinds` is over it (sql/ast.ts StageType). */
const setKind: ColumnKind = (() => {
	const width = rosterCodecOf(kindRosterCodes, setRoster()).width
	return {
		label: "set",
		type: { kind: "catalog", type: { kind: "builtin", name: "bit", length: width, array: false } },
		regtype: "bit",
		typmod: width,
		collations: ["default"]
	}
})()

/** The roster of the binary cases' set. */
function setRoster() {
	const base = baseOf(scalarOf("set").type)
	return base.carrier === "bits" ? base.roster : defect("the binary cases' set is a set")
}

/** A drawn case: its stage's columns, its rows, its admission, whether one row breaks it, and how many entered roles
 * the grant names (one more is left out). */
interface DrawnStage {
	readonly rows: number
	readonly columns: Arr.NonEmptyReadonlyArray<DrawnColumn>
	readonly admission: Admission
	/** The row whose checked int4 is -1, or none. */
	readonly breaks: "none" | number
	readonly listed: Listed
}

/**
 * A stage of one to four drawn columns, each of a kind and one of its collations, and the columns its admission checks
 * after them; of none to a few hundred rows, one of which may break the check; granted to one to three entered roles.
 */
export const stageCaseGen: Gen<DrawnStage> = (source) => {
	const rows = source.draw(oneOf([int(0, 0), int(1, 300)]))
	const kinds = source.draw(array(element(columnKinds), { min: 1, max: 4 }))
	const drawnColumn = (kind: ColumnKind): DrawnColumn => ({
		kind,
		collation: source.draw(element(kind.collations)),
		values: source.draw(array(scalarOf(kind.label).values, { min: rows, max: rows }))
	})
	const admission = source.draw(
		element<Admission>([
			"unchecked",
			"a domain",
			"a variant's row",
			"a set",
			"a hundred and one domains"
		])
	)
	const breaks: "none" | number =
		admissions[admission].breakable && rows > 0 && source.draw(element([false, true]))
			? source.draw(int(0, rows - 1))
			: "none"
	const positive = (broken: boolean): DrawnColumn => ({
		kind: int4Kind,
		collation: "default",
		values: Array.from({ length: rows }, (_, i) => (broken && i === breaks ? -1 : i + 1))
	})
	const checked = admissions[admission].columns(positive, drawnColumn)
	const [first, ...rest] = Arr.map(kinds, drawnColumn)
	return {
		rows,
		columns: [defined(first, "a drawn stage's first column"), ...rest, ...checked],
		admission,
		breaks,
		listed: source.draw(element<Listed>([1, 2, 3]))
	}
}

/**
 * Each admission (Admission): whether a row of it may break its check, its checked columns after the drawn ones (the
 * last `positive` the broken one), the checks over them, each column an index from `at`, the first of them, and the
 * column a Bind of the same values cast to `positive` reads, counted from the end.
 */
const admissions: {
	readonly [A in Admission]: {
		readonly breakable: boolean
		readonly columns: (
			positive: (broken: boolean) => DrawnColumn,
			drawn: (kind: ColumnKind) => DrawnColumn
		) => ReadonlyArray<DrawnColumn>
		readonly checks: (at: number, named: (type: string) => TypeRef) => ReadonlyArray<StageCheck>
		readonly bound: number
	}
} = {
	unchecked: { breakable: false, columns: () => [], checks: () => [], bound: 0 },
	"a domain": {
		breakable: true,
		columns: (positive) => [positive(true)],
		checks: (at, named) => [{ kind: "domain", column: at, domain: named("positive") }],
		bound: 1
	},
	"a variant's row": {
		breakable: true,
		columns: (positive, drawn) => [positive(true), drawn(textKind)],
		checks: (at, named) => [{ kind: "row", columns: [at, at + 1], type: named("pair") }],
		bound: 2
	},
	"a set": {
		breakable: false,
		columns: (_, drawn) => [drawn(setKind)],
		checks: (at, named) => [{ kind: "domain", column: at, domain: named("kinds") }],
		bound: 0
	},
	"a hundred and one domains": {
		breakable: true,
		columns: (positive) =>
			Array.from({ length: pastOneCall }, (_, i) => positive(i === pastOneCall - 1)),
		checks: (at, named) =>
			Array.from({ length: pastOneCall }, (_, i) => ({
				kind: "domain",
				column: at + i,
				domain: named("positive")
			})),
		bound: 1
	}
}

/** How many columns a drawn case's admission checks after its drawn ones. */
const checkedCount = (drawn: DrawnStage): number =>
	admissions[drawn.admission].columns(
		() => ({ kind: int4Kind, collation: "default", values: [] }),
		(kind) => ({ kind, collation: "default", values: [] })
	).length

/** The StageCopy a drawn case states, under `name`: its columns' kinds, and its admission's checks over the columns
 * after its drawn ones. */
export const copyOfCase = (name: string, drawn: DrawnStage, schema: string): StageCopy => {
	const checks = admissions[drawn.admission].checks(drawn.columns.length - checkedCount(drawn), (type) =>
		namedType(installedTypes(schema), type, [])
	)
	return {
		stage: name,
		columns: Arr.map(drawn.columns, (c): StageKind => ({
			type: c.kind.type,
			collation: c.collation
		})),
		checks,
		armed: Arr.flatMap(checks, (c) => (c.kind === "row" ? c.columns.slice(1) : []))
	}
}

/** Whether a drawn case's admission casts to `positive`, so a Bind of its values may be compared. */
export const bindsPositive = (drawn: DrawnStage): boolean => admissions[drawn.admission].bound > 0

/** The drawn rows as the stage's COPY streams them, ordinal first, each column as a Bind array of it is staged. */
export const copiedRowsOf = (drawn: DrawnStage): CopyRows =>
	succeeded(
		copyRows("Case", {
			document: 0,
			count: drawn.rows,
			columns: Arr.flatMap(drawn.columns, (c) => {
				const scalar = scalarOf(c.kind.label).type
				const spec = carrierSpecOf(scalar, kindRosterCodes)
				return measuredArray(
					columnSend(scalar, kindRosterCodes),
					"Case",
					Arr.map(c.values, (v) => succeeded(parseValue(spec, v)))
				).staged
			})
		})
	)

/**
 * What a case runs as, in a schema of its own that holds the ledger, the domain and the composite its admission
 * checks by, each entered role holding USAGE on it as an installation's roles hold it on their levels' schemas: a login
 * with CONNECT and TEMPORARY on the database, as migrate's sign-in grants it (sql/catalog.ts
 * signInBlock), PUBLIC's TEMPORARY revoked as the sign-in revokes it; `roles`, each granted to the login WITH INHERIT
 * FALSE, SET TRUE, as an installation grants its login its roles, the first `listed` the stage's grant names, the last
 * one it leaves out; and the ledger's fence (deploy/ledger/ledger.ts fenceQuery) over a table of the ledger's name the
 * login holds SELECT on, as every login holds it on its installation's ledger.
 */
interface StageRun {
	readonly schema: string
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
			yield* s.admin.query(
				`GRANT USAGE ON SCHEMA ${quoteIdent(schema)} TO ${quoteIdent(role.role)}`,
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
		yield* s.admin.query(
			`CREATE DOMAIN ${quoteIdent(schema)}."positive" AS pg_catalog.int4 CONSTRAINT "positive_check" CHECK (VALUE > 0)`,
			[]
		)
		yield* s.admin.query(
			`CREATE TYPE ${quoteIdent(schema)}."pair" AS ("a" ${quoteIdent(schema)}."positive", "b" pg_catalog.text)`,
			[]
		)
		yield* s.admin.query(
			`CREATE DOMAIN ${quoteIdent(schema)}."kinds" AS pg_catalog.bit(${String(setKind.typmod)}) CONSTRAINT "kinds_check" CHECK (pg_catalog.length(VALUE) = ${String(setKind.typmod)})`,
			[]
		)
		const cluster = Arr.map(roles, (r) => succeeded(roleInSpace({ kind: "stems" }, r.role)))
		const [first, ...rest] = cluster
		if (first === undefined) {
			throw new Error("a stage run of no role")
		}
		const run: StageRun = {
			schema,
			login,
			listed: [first, ...rest.slice(0, listed - 1)],
			unlisted: cluster[listed] ?? first,
			fence,
			ledger
		}
		return run
	})

/** The copy's texts as a case's login runs them (sql/emit.ts stageTexts). */
export const textsOf = (copy: StageCopy, run: StageRun): StageTexts => stageTexts(copy, run.fence)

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
			`SELECT ${quoteString(stageOrdinal)} AS n, 'integer'::pg_catalog.regtype::pg_catalog.oid AS t, -1 AS m, 0::pg_catalog.oid AS c, -1 AS i`,
			`SELECT ${quoteString(stageDocument)}, 'integer'::pg_catalog.regtype::pg_catalog.oid, -1, 0::pg_catalog.oid, 0`,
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
	`SELECT c.relpersistence::pg_catalog.text, (c.relnamespace = pg_catalog.pg_my_temp_schema())::pg_catalog.text, (c.relowner = SESSION_USER::pg_catalog.regrole)::pg_catalog.text, coalesce((SELECT pg_catalog.string_agg(CASE x.grantee WHEN 0 THEN 'PUBLIC' ELSE pg_catalog.pg_get_userbyid(x.grantee)::pg_catalog.text END || ' ' || x.privilege_type, ', ' ORDER BY x.privilege_type) FROM pg_catalog.aclexplode(c.relacl) AS x WHERE x.grantee <> c.relowner), '') FROM pg_catalog.pg_class AS c WHERE c.oid = ${quoteString(stageName(name))}::pg_catalog.regclass`

/**
 * The grants a stage's table holds beyond its owner's, as tableRead reads them: INSERT and SELECT to PUBLIC, which
 * records no pg_shdepend row on any role (PostgreSQL 19 acl.c aclmembers skips ACL_ID_PUBLIC), and which no other
 * session reaches, a temporary table being its own session's alone.
 */
export const stageGrants = "PUBLIC INSERT, PUBLIC SELECT"

/** The pg_shdepend rows that tie the stage to a role but its owner: its grants', none under a grant to PUBLIC. */
export const roleDependencies = (name: string): string =>
	`SELECT pg_catalog.count(*)::pg_catalog.text FROM pg_catalog.pg_shdepend AS d WHERE d.classid = 'pg_catalog.pg_class'::pg_catalog.regclass AND d.objid = ${quoteString(stageName(name))}::pg_catalog.regclass AND d.deptype <> 'o'`

/** The checked int4 column's values bound as one Bind array cast to the domain, as a Bind form admits them, counted. */
export const boundAdmission = (drawn: DrawnStage, schema: string): WireQuery => {
	const positive = defined(
		drawn.columns.at(-admissions[drawn.admission].bound),
		"the checked column"
	)
	return {
		_tag: "oneShot",
		sql: testSql(
			`SELECT pg_catalog.count(*)::pg_catalog.text FROM pg_catalog.unnest($1::${quoteIdent(schema)}."positive"[]) AS u`
		),
		params: [columnArray(plainType("int4"), positive.values)]
	}
}

/** The drawn case with the row that breaks its check, if one does, mended: its int4 1, as every other row's passes. */
export const mended = (drawn: DrawnStage): DrawnStage =>
	drawn.breaks === "none"
		? drawn
		: {
				...drawn,
				breaks: "none",
				columns: mapNonEmpty(drawn.columns, (c) => ({
					...c,
					values: Arr.map(c.values, (v, i) => (i === drawn.breaks && v === -1 ? 1 : v))
				}))
			}
