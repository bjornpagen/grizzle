/** What the property of distinct-probes.test.ts reads: its schema and template, its cases, and each case's count. */

import { Array as Arr, Effect } from "effect"
import { int4 } from "#compiler/public/fields.ts"
import { contained, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { type Installed, migratedTemplate, noPlaceholders } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import type { PgConnection } from "#test/support/pg.ts"
import { refusalOf } from "#test/support/substrate.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/** The source: rows of a unit g at their place n, each naming its unit's row of every target. */
const S = relation("S", { g: int4, n: int4 }, ["g", "n"])
/** A closed target each of whose fields is its key's: its containment's check is immediate. */
const E = relation("E", { g: int4 }, ["g"])
/** A closed target holding a field beyond its key: its containment's check is deferred to COMMIT. */
const B = relation("B", { g: int4, kind: int4 }, ["g"])
/** A mutable target: its containment is held at COMMIT by its probes. */
const M = relation("M", { g: int4, kind: int4 }, ["g"])
/**
 * A closed target keyed by (g, kind), which no key holds apart at g alone: the containment of S's g in K's g is the rule
 * judge's (laws/model/plan.ts containmentDischarge), its probe of K read at COMMIT over every row the transaction wrote
 * of S, a delta of many rows.
 */
const K = relation("K", { g: int4, kind: int4 }, ["g", "kind"])

/** The targets a source row names, by the kind of check each containment into it is. */
export const targets = [
	{ name: "a closed target, checked at the statement", relation: E },
	{ name: "a closed target, checked at COMMIT", relation: B },
	{ name: "a mutable target", relation: M },
	{ name: "a closed target the judge probes at COMMIT", relation: K }
] as const

type Target = (typeof targets)[number]["name"]

/**
 * The targets whose checks read each distinct key once: every one but M, whose containment, into a target a write
 * changes, is held by its row triggers at COMMIT, one probe for each row (laws/model/plan.ts RuleHolder `rows`).
 */
const searchedTargets = Arr.filter(targets, (t) => t.relation !== M)

/** A mutable source: rows of a unit g at their place n, each naming its unit's B row. */
const P = relation("P", { g: int4, n: int4 }, ["g", "n"])

/**
 * Four containments out of S, one into each target, and P's into B, deferred and from a source a write deletes from,
 * every relation keyed by its unit g first.
 */
const Distinct = schema(
	"DistinctProbes",
	[S, E, B, M, K, P],
	[
		unit("Unit", { g: int4 }, "keyed"),
		mutable(M),
		mutable(P),
		contained(on(P, "g"), on(B, "g")),
		contained(on(S, "g"), on(E, "g")),
		contained(on(S, "g"), on(B, "g")),
		contained(on(S, "g"), on(M, "g")),
		contained(on(S, "g"), on(K, "g"))
	]
)

/** The INSERT of each target's rows at units 1 to `keys`, `kind` 0 where the target holds one. */
const targetRows = (names: ReturnType<typeof namesOf>, keys: number): ReadonlyArray<string> => {
	const units = `pg_catalog.generate_series(1, ${String(keys)}) AS g`
	const kinded = (into: string, g: string, kind: string) =>
		`INSERT INTO ${into} (${g}, ${kind}) SELECT g, 0 FROM ${units}`
	return [
		`INSERT INTO ${names.table(E)} (${names.column(E, "g")}) SELECT g FROM ${units}`,
		kinded(names.table(B), names.column(B, "g"), names.column(B, "kind")),
		kinded(names.table(M), names.column(M, "g"), names.column(M, "kind")),
		kinded(names.table(K), names.column(K, "g"), names.column(K, "kind"))
	]
}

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
 * One case in its transaction: every target's row at each of `keys` units written and judged, the constraints deferred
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
		yield* Effect.forEach(targetRows(names, c.keys), (sql) => connection.query(sql, []))
		yield* connection.query("SET CONSTRAINTS ALL IMMEDIATE", [])
		yield* connection.query("SET CONSTRAINTS ALL DEFERRED", [])
		const counted = Effect.map(
			connection.queryValues(
				`SELECT ${Arr.join(
					Arr.map(
						searchedTargets,
						(t) =>
							`(SELECT COALESCE(pg_catalog.sum(pg_catalog.pg_stat_get_xact_numscans(i.indexrelid)), 0) FROM pg_catalog.pg_index AS i WHERE i.indrelid = '${names.table(t.relation)}'::pg_catalog.regclass)::text`
					),
					", "
				)}`,
				[]
			),
			(rows) => Arr.map(searchedTargets, (_, i) => Number(rows[0]?.[i]))
		)
		const before = yield* counted
		yield* connection.query(
			`INSERT INTO ${table} (${names.column(S, "g")}, ${names.column(S, "n")}) SELECT n % ${String(c.keys)} + 1, n FROM pg_catalog.generate_series(0, ${String(c.rows - 1)}) AS n`,
			[]
		)
		yield* connection.query("SET CONSTRAINTS ALL IMMEDIATE", [])
		const after = yield* counted
		return Arr.map(searchedTargets, (t, i) => ({
			target: t.name,
			searches: (after[i] ?? 0) - (before[i] ?? 0)
		})) satisfies Searched
	})

/** What two concurrent writers left on each target's row they both name: its xmax, 0 where no writer locked it. */
type Locked = ReadonlyArray<{ readonly target: Target; readonly xmax: string }>

/**
 * Two writers, each a session of its own in a transaction left open, each inserting a source row at unit 1 and running
 * its checks as at COMMIT (SET CONSTRAINTS ALL IMMEDIATE), every target's row at unit 1 committed before either begins;
 * then each target's row at unit 1 read by the second writer with its xmax, which PostgreSQL sets to the locker's
 * transaction id where one writer's check locks the row (a foreign key's FOR KEY SHARE) and to a MultiXact where both
 * do, and leaves 0 where no check locks it. Both writers then roll back.
 */
export const lockedByTwoWriters = (
	installed: Installed,
	writers: readonly [RawSession, RawSession]
) =>
	Effect.gen(function* () {
		const names = namesOf(installed)
		const [first, second] = writers
		yield* first.query("BEGIN", [])
		yield* Effect.forEach(targetRows(names, 1), (sql) => first.query(sql, []))
		yield* first.query("COMMIT", [])
		yield* Effect.forEach(Arr.zip(writers, [0, 1] as const), ([w, n]) =>
			Effect.gen(function* () {
				yield* w.query("BEGIN", [])
				yield* w.query(
					`INSERT INTO ${names.table(S)} (${names.column(S, "g")}, ${names.column(S, "n")}) VALUES (1, ${String(n)})`,
					[]
				)
				yield* w.query("SET CONSTRAINTS ALL IMMEDIATE", [])
			})
		)
		const rows = yield* second.values(
			`SELECT ${Arr.join(
				Arr.map(
					targets,
					(t) =>
						`(SELECT r.xmax::pg_catalog.text FROM ${names.table(t.relation)} AS r WHERE r.${names.column(t.relation, "g")} = 1)`
				),
				", "
			)}`,
			[]
		)
		yield* Effect.forEach(writers, (w) => w.query("ROLLBACK", []))
		return Arr.map(targets, (t, i) => ({
			target: t.name,
			xmax: String(rows[0]?.[i])
		})) satisfies Locked
	})

/** Whether a parked case deletes the row naming the unmet key before the checks run. */
export const parkedCases = ["the unmet row deleted", "the unmet row kept"] as const

export type ParkedCase = (typeof parkedCases)[number]

/**
 * One parked case in its transaction: B's row at unit 1 written and judged, the constraints deferred again; one INSERT
 * of P's rows at units 1 and 2, B holding no row at 2, which P's deferred containment parks for COMMIT; then, where the
 * case says, the row at unit 2 deleted; then the checks run as at COMMIT (SET CONSTRAINTS ALL IMMEDIATE). The SQLSTATE
 * they refused under, none where they passed.
 */
export const parked = (installed: Installed, connection: PgConnection, c: ParkedCase) =>
	Effect.gen(function* () {
		const names = namesOf(installed)
		yield* connection.query("SET CONSTRAINTS ALL DEFERRED", [])
		yield* connection.query(
			`INSERT INTO ${names.table(B)} (${names.column(B, "g")}, ${names.column(B, "kind")}) VALUES (1, 0)`,
			[]
		)
		yield* connection.query("SET CONSTRAINTS ALL IMMEDIATE", [])
		yield* connection.query("SET CONSTRAINTS ALL DEFERRED", [])
		yield* connection.query(
			`INSERT INTO ${names.table(P)} (${names.column(P, "g")}, ${names.column(P, "n")}) VALUES (1, 0), (2, 0)`,
			[]
		)
		if (c === "the unmet row deleted") {
			yield* connection.query(`DELETE FROM ${names.table(P)} WHERE ${names.column(P, "g")} = 2`, [])
		}
		const refusal = yield* refusalOf(connection.query("SET CONSTRAINTS ALL IMMEDIATE", []))
		return refusal._tag === "Some" ? refusal.value.code : undefined
	})
