/**
 * Generations, the bulk load's schema of a partial generation contained in a relation the same statement inserts:
 * `Elder(family, n)`, the keyed unit Elders, each family's generations, and `Heir(heir) → family, n`, the keyed unit
 * Heirs, each heir of one generation, whose generation's predecessor (`pred(n)`, a partial generation, none at n 0) is
 * contained in Elder. Its one write program inserts a document's elders and heirs from one input, neither reading the
 * other, so its flight writes both in one statement, Elder's insert a CTE before Heir's, and a heir's admit reads its
 * predecessor generation over the staged row (load/checks.ts generatedOver), as its column stores it, against the
 * statement's elders and Elder's store: the read plans.test's analysed store holds to a seek of Elder's whole key.
 *
 * @module
 */
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4, natural } from "#compiler/public/fields.ts"
import { contained, login, on, pred, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { loaded, workload } from "#compiler/public/workload.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { migratedOnceTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { Premise } from "#test/support/load/explain.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"

const Elder = relation("Elder", { family: int4, n: natural }, ["family", "n"])
const Heir = relation("Heir", { heir: int4, family: int4, n: natural }, ["heir"])

/** Generations, its login `generations` and its one write program, loaded and per call. */
export const generationsAt = (name: string) => {
	const full = schema(
		name,
		[Elder, Heir],
		[
			unit("Elders", { family: int4 }),
			unit("Heirs", { heir: int4 }),
			contained(on(Heir, "family", pred("n")), on(Elder, "family", "n"))
		]
	)
	const loader = role(
		full,
		"loader",
		{ Elder, Heir },
		{ writes: { Elder: "insert", Heir: "insert" }, contexts: [], scope: {} }
	)
	const load = ChangeSet.empty(loader).insertAll({ Elder: [], Heir: [] })
	return {
		schema: full,
		Elder,
		Heir,
		login: login(full, "generations", [loader], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(loader, { load: loaded(load), once: load })]
		})
	}
}

/** Generations installed by its one migration, cloned for each need of a case. */
export const generationsTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "load generations",
	stored: [],
	live: [],
	options: {
		label: "generations",
		first: (name) => {
			const s = generationsAt(name)
			return { schema: s.schema, logins: [s.login] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})

/** The families and the generations of each Elder's sizing holds: rows enough that a read of one family's is a seek. */
const sizedFamilies = 200
const sizedGenerations = 50

/**
 * The owner's statements that size Elder and analyse it, in the planning transaction: the generations 0 to
 * sizedGenerations - 1 of the negative families -1 to -sizedFamilies, which no document names, then ANALYZE, its
 * statistics as autoanalyze would gather them.
 */
export const elderSizingOf = (installed: Installed): ReadonlyArray<string> => {
	const names = namesOf(installed)
	const s = generationsAt(installed.declared)
	const elder = names.table(s.Elder)
	return [
		`INSERT INTO ${elder} (${names.column(s.Elder, "family")}, ${names.column(s.Elder, "n")}) SELECT -f, g FROM pg_catalog.generate_series(1, ${sizedFamilies}) AS f, pg_catalog.generate_series(0, ${sizedGenerations - 1}) AS g`,
		`ANALYZE ${elder}`
	]
}

/** Elder analysed: its pg_class.reltuples above zero, so the planner prices a read of it by its statistics. */
export const elderAnalysed = (installed: Installed): Premise => {
	const elder = namesOf(installed).table(generationsAt(installed.declared).Elder)
	return {
		name: "Elder's store is analysed (reltuples > 0)",
		sql: `SELECT c.reltuples > 0 FROM pg_catalog.pg_class AS c WHERE c.oid = '${elder}'::pg_catalog.regclass`
	}
}
