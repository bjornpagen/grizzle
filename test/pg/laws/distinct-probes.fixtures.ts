/** What the property of distinct-probes.test.ts reads: its schema and template, its cases, and each case's count. */

import { Array as Arr, Effect } from "effect"
import { int4 } from "#compiler/public/fields.ts"
import { contained, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { type Installed, migratedTemplate, noPlaceholders } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import type { PgConnection } from "#test/support/pg.ts"

/** The source: rows of a unit g at their place n, each naming its unit's row of every target. */
const S = relation("S", { g: int4, n: int4 }, ["g", "n"])
/**
 * A closed target keyed by (g, x), which no key holds apart at g alone: the containment of S's g in K's g is the rule
 * judge's (laws/model/plan.ts containmentDischarge), its probe of K read at COMMIT over every row the transaction wrote
 * of S, a delta of many rows.
 */
const K = relation("K", { g: int4, x: int4 }, ["g", "x"])

/** The targets a source row names, by the kind of check each containment into it is. */
const targets = [{ name: "a closed target the judge probes at COMMIT", relation: K }] as const

type Target = (typeof targets)[number]["name"]

/** The containment out of S into each target, every relation keyed by its unit g first. */
const Distinct = schema(
	"DistinctProbes",
	[S, K],
	[unit("Unit", { g: int4 }, "keyed"), contained(on(S, "g"), on(K, "g"))]
)

/** A target's rows at units 1 to `keys`. */
const targetRows = (names: ReturnType<typeof namesOf>, keys: number): string =>
	`INSERT INTO ${names.table(K)} (${names.column(K, "g")}, ${names.column(K, "x")}) SELECT g, 0 FROM pg_catalog.generate_series(1, ${String(keys)}) AS g`

export const distinctTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "distinct probes",
	content: { schema: Distinct.name, logins: [] },
	versions: [{ schema: Distinct, declarations: noDeclarations }],
	options: {
		label: "distinct_probes",
		extensions: [],
		compile: fixtureInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})

/** A case: `rows` source rows written by one statement, spread evenly over `keys` units. */
export interface DistinctCase {
	readonly rows: number
	readonly keys: number
}

/** The cases: one row; many rows at one key; many rows at a few keys; many rows each at its own key. */
export const distinctCases: Arr.NonEmptyReadonlyArray<DistinctCase> = [
	{ rows: 1, keys: 1 },
	{ rows: 64, keys: 1 },
	{ rows: 4096, keys: 1 },
	{ rows: 4096, keys: 16 },
	{ rows: 256, keys: 256 }
]

/** What a case's checks searched of each target's indexes. */
type Searched = ReadonlyArray<{ readonly target: Target; readonly searches: number }>

/**
 * One case in its transaction: K's row at each of `keys` units written and judged, the constraints deferred
 * again, then `rows` source rows written by one INSERT, `n` running over the rows and `g` over the units in turn, and
 * the checks run as at COMMIT (SET CONSTRAINTS ALL IMMEDIATE); each target's index searches counted around the insert
 * and the checks (pg_stat_get_xact_numscans over the target's indexes, which PostgreSQL 19 counts once per descent of a
 * B-tree), so a check that probes its target once per source row counts `rows`, one that probes it once per distinct
 * key `keys`.
 */
export const searched = (installed: Installed, connection: PgConnection, c: DistinctCase) =>
	Effect.gen(function* () {
		const names = namesOf(installed)
		const table = names.table(S)
		yield* connection.query("SET CONSTRAINTS ALL DEFERRED", [])
		yield* connection.query(targetRows(names, c.keys), [])
		yield* connection.query("SET CONSTRAINTS ALL IMMEDIATE", [])
		yield* connection.query("SET CONSTRAINTS ALL DEFERRED", [])
		const counted = Effect.map(
			connection.queryValues(
				`SELECT ${Arr.join(
					Arr.map(
						targets,
						(t) =>
							`(SELECT COALESCE(pg_catalog.sum(pg_catalog.pg_stat_get_xact_numscans(i.indexrelid)), 0) FROM pg_catalog.pg_index AS i WHERE i.indrelid = '${names.table(t.relation)}'::pg_catalog.regclass)::text`
					),
					", "
				)}`,
				[]
			),
			(rows) => Arr.map(targets, (_, i) => Number(rows[0]?.[i]))
		)
		const before = yield* counted
		yield* connection.query(
			`INSERT INTO ${table} (${names.column(S, "g")}, ${names.column(S, "n")}) SELECT n % ${String(c.keys)} + 1, n FROM pg_catalog.generate_series(0, ${String(c.rows - 1)}) AS n`,
			[]
		)
		yield* connection.query("SET CONSTRAINTS ALL IMMEDIATE", [])
		const after = yield* counted
		return Arr.map(targets, (t, i) => ({
			target: t.name,
			searches: (after[i] ?? 0) - (before[i] ?? 0)
		})) satisfies Searched
	})
