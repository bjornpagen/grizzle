/**
 * Lineage, the bulk load's schema of a reference whose target the same per-call statement inserts: `Parent(parent)`,
 * the sealed unit Parents, and `Child(child) → parent`, the keyed unit Children, each child's parent contained in Parent.
 * Parent holds its key alone, so the containment's foreign key references every field of its target and is immediate
 * (laws/model/model.ts, the schema-wide deferral defers one into a target with fields it does not reference). Its one
 * write program inserts a document's parent and child from one input, neither reading the other, so the per-call path
 * writes both in one statement (write/program/single.ts), the parent's insert a CTE before the child's, the foreign key
 * checked at the statement's end; `load` is the loaded member, `once` the per-call one.
 *
 * @module
 */
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { contained, login, on, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { loaded, workload } from "#compiler/public/workload.ts"
import { migratedOnceTemplate } from "#test/support/installed.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"

const Parent = relation("Parent", { parent: int4 }, ["parent"])
const Child = relation("Child", { child: int4, parent: int4 }, ["child"])

/** Lineage, its login `lineage` and its one write program, loaded and per call. */
export const lineageAt = (name: string) => {
	const full = schema(
		name,
		[Parent, Child],
		[
			unit.sealed("Parents", { parent: int4 }),
			unit("Children", { child: int4 }),
			contained(on(Child, "parent"), on(Parent, "parent"))
		]
	)
	const loader = role(
		full,
		"loader",
		{ Parent, Child },
		{ writes: { Parent: "insert", Child: "insert" }, contexts: [], scope: {} }
	)
	const load = ChangeSet.empty(loader).insertAll({ Parent: [], Child: [] })
	return {
		schema: full,
		Parent,
		Child,
		login: login(full, "lineage", [loader], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(loader, { load: loaded(load), once: load })]
		})
	}
}

/** Lineage installed by its one migration, cloned for each need of a case. */
export const lineageTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "load reference",
	options: {
		label: "lineage",
		first: (name) => {
			const s = lineageAt(name)
			return { schema: s.schema, logins: [s.login] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})
