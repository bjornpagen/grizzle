/**
 * The installation of a role as the refusal pass reads it (write/refusal/tables.ts PassCatalog), read off the role's
 * artifacts: the tables, views and domains its statements read and cast to.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	extendNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { identifierOf } from "#compiler/core/identity.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { fieldColumnType, lawColumnType } from "#compiler/ir/physical.ts"
import type { HeadingColumn } from "#compiler/ir/rel.ts"
import { viewColumns } from "#compiler/physical/access/world-views.ts"
import { fieldGeneration, lawColumnGeneration } from "#compiler/physical/ddl/expr.ts"
import type { RoleArtifacts } from "#compiler/program/schema.ts"
import { nameKey, type NameKey, type Select } from "#compiler/sql/ast.ts"
import { arrayOf, col, provedSelect, table, target } from "#compiler/sql/build.ts"
import type { PassCatalog, PassColumn, PassTable } from "#compiler/write/refusal/tables.ts"

/** The key of a named type, of no array and no typmod. */
const namedKey = (type: TypeRef): string | undefined =>
	type.kind === "named" ? `${type.schema}\u0000${type.name}` : undefined

/**
 * The installation of a role as the pass reads it (PassCatalog): its base's ordinary relations' tables, each field's
 * column then each law column the law model adds, in table order; each whole view of a relation, its relation's every
 * column and each closed id's decoded column (physical/access/world-views.ts viewColumns), and each of the role's world
 * views, its definition; and each domain a stored field is declared by, a field's own or a law column's, by its base.
 */
export const passCatalog = (artifacts: RoleArtifacts): PassCatalog => {
	const { names, laws } = artifacts
	/** What a generated field's expression is lowered over: no law column, since it reads the row's written fields. */
	const reads = { names, lawColumnsOf: () => new Map() }
	const tables = new Map<NameKey, PassTable>()
	const views = new Map<NameKey, Select>()
	const bases = new Map<string, TypeRef>()
	for (const { relation } of laws.relations.values()) {
		const name = names.relation(relation.name)
		const fields = mapNonEmpty(relation.fields, (f): PassColumn => {
			const base = lawColumnType(names, f.type).type
			const own = namedKey(fieldColumnType(names, f.type).type)
			if (own !== undefined) {
				bases.set(own, base)
			}
			return {
				name: names.column(relation.name, f.name),
				type: base,
				generation: fieldGeneration(reads, relation, f)
			}
		})
		const lawColumns = laws.natives.flatMap((n): ReadonlyArray<PassColumn> =>
			n.namespace === "column" && n.object.relation.name === relation.name
				? [
						{
							name: n.object.column,
							type: lawColumnType(names, n.object.field.type).type,
							generation:
								n.object.value.kind === "drawn"
									? { kind: "plain" }
									: lawColumnGeneration(
											reads,
											n.object,
											n.object.value,
											`column ${n.object.column}`
										)
						}
					]
				: []
		)
		tables.set(nameKey(name), {
			name,
			columns: extendNonEmpty(fields, lawColumns),
			primary: mapNonEmpty(relation.primary.fields, (f) => names.column(relation.name, f.name)),
			inserts: relation.inserts
		})
		const heading: NonEmptyReadonlyArray<HeadingColumn> = relation.heading
		const alias = "__viewed"
		const whole = viewColumns(
			names,
			identifierOf,
			heading,
			(c) => names.column(relation.name, c.name),
			(c) => col(alias, names.column(relation.name, c.name))
		)
		views.set(
			nameKey(names.wholeView(relation.name)),
			provedSelect(
				"keyed",
				whole.map((c) => ({ ...target(c.value), name: { kind: "as", alias: c.name } })),
				[table(name.schema, name.name, alias)],
				[]
			)
		)
	}
	for (const view of artifacts.world.views) {
		views.set(nameKey(view.binding.name), view.definition)
	}
	return {
		table: (key) => tables.get(key),
		view: (key) => views.get(key),
		base: (type) => {
			const key = namedKey(type)
			const base = key === undefined ? undefined : (bases.get(key) ?? baseOfNamed(artifacts, type))
			if (base === undefined || !type.array) {
				return base ?? type
			}
			return defined(arrayOf(base), "a domain whose array a statement casts to has an array type")
		}
	}
}

/** The base a named type no stored field declares holds its values as, by the installation's catalog (sql/bind.ts
 * ReadCatalog namedBase): a roster's code or bits, the digest's bytea; none for a type the catalog holds as itself. */
const baseOfNamed = (artifacts: RoleArtifacts, type: TypeRef): TypeRef | undefined =>
	type.kind === "named"
		? artifacts.catalog.namedBase({ schema: type.schema, name: type.name })
		: undefined
