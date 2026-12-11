/** What identity-heads.test.ts reads: the schemas, their templates, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Record as Rec, String as Str } from "effect"
import { planNodes } from "#bench/harness/explain.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { Num, Type } from "#compiler/public/compute.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { contained, derived, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Installed, migratedTemplate, noPlaceholders } from "#test/support/install-migrate.ts"
import { judgeRun, judgedStatementsOf, scannedTableOf } from "#test/support/judge.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import type { PgConnection } from "#test/support/pg.ts"

/** The identities of integer arithmetic a head states its key through, each over T's k. */
const forms = ["k + 0", "k - 0", "k * 1", "(k + 0) * 1"] as const
type Form = (typeof forms)[number]

/** The key's type: an int4's identity computes in bigint, an int8's in numeric (lower/conservative/expr/total.ts). */
const keyTypes = ["int4", "int8"] as const
type KeyType = (typeof keyTypes)[number]

interface IdentityCase {
	readonly form: Form
	readonly key: KeyType
}

/** The box: every form over every key type. */
export const identityGen: Gen<IdentityCase> = (s) => ({
	form: s.draw(element(forms)),
	key: s.draw(element(keyTypes))
})

export type IdentityFeature = "an identity computed in bigint" | "an identity computed in numeric"

export const identityFeatures: readonly [IdentityFeature, ...Array<IdentityFeature>] = [
	"an identity computed in bigint",
	"an identity computed in numeric"
]

/**
 * The schema of a key type and a form: T, S on a base level, each mutable inside the unit of its key, so the
 * containment over them is a probed rule; D, whose one rule finds T's k through the form, cast back to the key's type;
 * and S's j contained in D's k above. Inserting an S row probes D at its j, which reads T at the head's value. One
 * builder a key type, as a field's type and its literals are typed by it.
 */
const int4Schema = (form: Form) => {
	const T = relation("T", { k: int4, a: int4 }, ["k"])
	const S = relation("S", { j: int4 }, ["j"])
	const Base = schema(
		`identity_int4_${forms.indexOf(form)}`,
		[T, S],
		[unit("Ks", { k: int4 }, "keyed"), unit("Js", { j: int4 }, "keyed"), mutable(T), mutable(S)]
	)
	const D = derived(
		"D",
		query(Base).rule((r) => {
			const { k } = v(T, "t")
			const head =
				form === "k + 0"
					? Type.cast(Num.add(k, 0), int4)
					: form === "k - 0"
						? Type.cast(Num.sub(k, 0), int4)
						: form === "k * 1"
							? Type.cast(Num.mul(k, 1), int4)
							: Type.cast(Num.mul(Num.add(k, 0), 1n), int4)
			return r.match(T, { k }).find({ k: head })
		})
	)
	return {
		T,
		S,
		schema: schema.extend([Base], `${Base.name}_1`, [D], [contained(on(S, "j"), on(D, "k"))])
	}
}

const int8Schema = (form: Form) => {
	const T = relation("T", { k: int8, a: int4 }, ["k"])
	const S = relation("S", { j: int8 }, ["j"])
	const Base = schema(
		`identity_int8_${forms.indexOf(form)}`,
		[T, S],
		[unit("Ks", { k: int8 }, "keyed"), unit("Js", { j: int8 }, "keyed"), mutable(T), mutable(S)]
	)
	const D = derived(
		"D",
		query(Base).rule((r) => {
			const { k } = v(T, "t")
			const head =
				form === "k + 0"
					? Type.cast(Num.add(k, 0n), int8)
					: form === "k - 0"
						? Type.cast(Num.sub(k, 0n), int8)
						: form === "k * 1"
							? Type.cast(Num.mul(k, 1n), int8)
							: Type.cast(Num.mul(Num.add(k, 0n), 1n), int8)
			return r.match(T, { k }).find({ k: head })
		})
	)
	return {
		T,
		S,
		schema: schema.extend([Base], `${Base.name}_1`, [D], [contained(on(S, "j"), on(D, "k"))])
	}
}

const caseKey = (drawn: IdentityCase): string => `${drawn.key} ${drawn.form}`

/** Each case's schema, by its key. */
const built = Object.freeze(
	Rec.fromEntries(
		Arr.flatMap(keyTypes, (key) =>
			Arr.map(
				forms,
				(form) =>
					[caseKey({ key, form }), key === "int4" ? int4Schema(form) : int8Schema(form)] as const
			)
		)
	)
)

const builtOf = (drawn: IdentityCase) => {
	const b = built[caseKey(drawn)]
	assert.ok(b !== undefined, `a schema for ${caseKey(drawn)}`)
	return b
}

/** Each schema installed through its first migration, its tables empty, by its case's key. */
export const identityTemplates = Rec.fromEntries(
	Arr.map(Rec.toEntries(built), ([key, b]) => [
		key,
		migratedTemplate({
			declaredIn: import.meta,
			name: `identity heads ${key}`,
			content: { schema: b.schema.name, logins: [] },
			versions: [{ schema: b.schema, declarations: noDeclarations }],
			options: {
				label: b.schema.name,
				extensions: [],
				compile: compileInstallation,
				ambient: ordinarySession,
				review: noPlaceholders
			}
		})
	])
)

export const templateKey = caseKey

/** The rows of T a case stands its S row over: 64 keys, so a read of T whole reads past one key's row. */
const population = 64

/**
 * One case in its one transaction, which the case's end rolls back: T's 64 rows written and judged, an S row at a key
 * of T written, and every statement of the judge explained as it would run over that write (judge.ts judgeRun).
 * Every scan of T is an index scan of an index over T's columns whose condition reads k, and T holds no index over an
 * expression: the head's identity reads T by its key, as `k` itself, never an expression an index of its own serves.
 */
export const runIdentity = (
	installed: Installed,
	connection: PgConnection,
	drawn: IdentityCase,
	c: Case<IdentityFeature>
) =>
	Effect.gen(function* () {
		c.note(
			drawn.key === "int4" ? "an identity computed in bigint" : "an identity computed in numeric"
		)
		const { T, S } = builtOf(drawn)
		const names = namesOf(installed)
		yield* connection.query("SET CONSTRAINTS ALL DEFERRED", [])
		yield* connection.query(
			`INSERT INTO ${names.table(T)} (${names.column(T, "k")}, ${names.column(T, "a")}) SELECT i, 0 FROM pg_catalog.generate_series(1, ${population}) AS g(i)`,
			[]
		)
		yield* connection.query("SET CONSTRAINTS ALL IMMEDIATE", [])
		yield* connection.query("SET CONSTRAINTS ALL DEFERRED", [])
		yield* connection.query(
			`INSERT INTO ${names.table(S)} (${names.column(S, "j")}) VALUES (7)`,
			[]
		)
		const expressions = yield* connection.queryValues(
			`SELECT count(*)::int4 FROM pg_catalog.pg_index WHERE indrelid = '${names.table(T)}'::regclass AND indexprs IS NOT NULL`,
			[]
		)
		assert.equal(
			Number(expressions[0]?.[0]),
			0,
			`${Formatter.format(drawn)}: T holds no index over an expression`
		)
		const plans = yield* judgeRun(
			(sql, params) => connection.queryValues(sql, params),
			installed.installation,
			judgedStatementsOf(installed.installation)
		)
		const table = names.tableIdent(T)
		const scans = Arr.flatMap(plans, ({ plan }) =>
			Arr.filter(Arr.fromIterable(planNodes(plan)), (n) =>
				Option.exists(scannedTableOf(n), (t) => t === table)
			)
		)
		assert.ok(scans.length > 0, `${Formatter.format(drawn)}: the judge reads T`)
		for (const n of scans) {
			assert.ok(
				(n.nodeType === "Index Scan" || n.nodeType === "Index Only Scan") &&
					Option.exists(n.indexCond, Str.includes(names.columnIdent(T, "k"))),
				`${Formatter.format(drawn)}: the judge reads T by a ${n.nodeType} of ${Option.getOrElse(n.index, () => "no index")} at ${Option.getOrElse(n.indexCond, () => "no condition")}, where it reads it by its key's index at k`
			)
		}
		yield* connection.query("SET CONSTRAINTS ALL IMMEDIATE", [])
	})
