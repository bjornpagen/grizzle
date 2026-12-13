/**
 * What an UPDATE of a stored relation's table meets of its stored generated columns (sql/generation.ts), read from the
 * law model: each generated field, `GENERATED ALWAYS AS (<expr>) STORED` (physical/ddl/tables.ts fieldGeneration), and
 * each generated law column, its term under its guard over the row's written fields, a generated field read through its
 * own expression (tables.ts lawColumnGeneration, lowerWrittenRow); and the anchor among the columns the UPDATE's
 * updater may assign.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { fieldReads, predicateTable, type ScalarExpr } from "#compiler/ir/expr.ts"
import {
	generatedExprs,
	type LawField,
	type NativeOf,
	type RelationInfo,
	type TheoryRelation
} from "#compiler/ir/law.ts"
import type { LawModel, NamedNative } from "#compiler/laws/model/model.ts"
import { nameKey, type ObjectName } from "#compiler/sql/ast.ts"
import {
	type StoredGenerated,
	type TableGeneration,
	tableGeneration
} from "#compiler/sql/generation.ts"

/** An expression's size: the distinct nodes of its tree (ir/expr.ts predicateTable), what a row's evaluation visits. */
const sizeOf = (expr: ScalarExpr): number => Object.keys(predicateTable(expr).exprs).length

/** The installed columns and the size a read of a column stands for in an installed expression. */
interface Read {
	readonly columns: ReadonlyArray<string>
	readonly size: number
}

/** Reads `reads` taken together: each column once, their sizes summed beside `size`. */
const together = (size: number, reads: ReadonlyArray<Read>): Read => ({
	columns: [...new Set(reads.flatMap((r) => r.columns))],
	size: reads.reduce((sum, r) => sum + r.size, size)
})

/**
 * A field as an installed expression reads it: an assignable field by its column; a generated field by the columns and
 * size of its own expression, which the installed expression holds in its place, read through the fields its
 * generation reads (ir/law.ts GenerationWriting `reads`), each a handle the theory resolved.
 */
const fieldRead = (field: LawField): Read => {
	switch (field.writing.kind) {
		case "generated":
			return together(sizeOf(field.writing.expr), field.writing.reads.map(fieldRead))
		case "keyGenerated":
		case "caller":
		case "drawn":
		case "instant":
		case "place":
		case "accumulated":
			return { columns: [field.column], size: 0 }
	}
}

/**
 * The generation of one ordinary relation's table, whoever updates it (`generationOf` projects it through an Updater):
 * its stored generated columns, in its fields' order then its law columns' order, each with the installed columns its
 * expression reads and its size; and the columns an UPDATE may assign at all, every field but a generated one, which
 * PostgreSQL computes, and every drawn law column, which only grizzle writes, as a field it draws is.
 */
export interface GenerationBasis {
	readonly stored: ReadonlyArray<StoredGenerated>
	readonly assignable: ReadonlySet<string>
}

/**
 * Each ordinary relation's generation basis (`GenerationBasis`), by name, read once from its fields and the law model's
 * law columns on its table, as the law model is built (LawModel `generations`). A generated law column's expression
 * reads its row by name (ir/law.ts generatedExprs): a field, or a drawn law column, as PostgreSQL reads no generated
 * column in another's expression.
 */
export const generationBases = (
	relations: Readonly<Record<string, TheoryRelation>>,
	natives: ReadonlyArray<NamedNative>
): ReadonlyMap<string, GenerationBasis> => {
	const ordinary = Object.values(relations).flatMap((r) => (r.kind === "relation" ? [r] : []))
	const lawColumns = new Map(
		ordinary.map((r) => [r.name, new Array<NativeOf<"LawColumn">>()] as const)
	)
	for (const n of natives) {
		if (n.object.kind === "LawColumn") {
			defined(
				lawColumns.get(n.object.relation.name),
				`the ordinary relation ${n.object.relation.name} a law column is a column of`
			).push(n.object)
		}
	}
	return new Map(
		ordinary.map((r) => [r.name, basisOf(r, defined(lawColumns.get(r.name), r.name))] as const)
	)
}

/** One relation's generation basis (`generationBases`), its law columns `lawColumns`. */
const basisOf = (
	info: RelationInfo,
	lawColumns: ReadonlyArray<NativeOf<"LawColumn">>
): GenerationBasis => {
	const fields = new Map<string, LawField>(info.fields.map((f) => [f.name, f] as const))
	const drawn = new Set<string>(
		lawColumns.flatMap((c): ReadonlyArray<string> => (c.value.kind === "drawn" ? [c.column] : []))
	)
	/** A name a generated law column's expression reads: a field, or a drawn law column, by its column. */
	const read = (name: string): Read => {
		const field = fields.get(name)
		if (field !== undefined) {
			return fieldRead(field)
		}
		if (drawn.has(name)) {
			return { columns: [name], size: 0 }
		}
		defect(`the column ${name} a generated law column of ${info.name} reads`)
	}
	const stored = (column: string, of: Read): StoredGenerated => ({
		column,
		reads: of.columns,
		size: of.size
	})
	return {
		stored: [
			...info.fields.flatMap((f) =>
				f.writing.kind === "generated" ? [stored(f.column, fieldRead(f))] : []
			),
			...lawColumns.flatMap((c) => {
				if (c.value.kind === "drawn") {
					return []
				}
				const exprs = generatedExprs(c.value)
				return [
					stored(
						c.column,
						together(
							exprs.reduce((sum, e) => sum + sizeOf(e), 0),
							exprs.flatMap((e) => fieldReads([e])).map(read)
						)
					)
				]
			})
		],
		assignable: new Set([
			...info.fields.flatMap((f) => (f.writing.kind === "generated" ? [] : [f.column])),
			...drawn
		])
	}
}

/**
 * Who runs a compilation's UPDATEs, and what each may assign: reality, the tables' owner, any assignable column (a
 * migration's UPDATEs, a write of reality's, a unit function's, which runs SECURITY DEFINER); or a role, only the
 * assignable columns its grants list (`updates`, physical/ddl/roles.ts roleUpdates), since PostgreSQL refuses an UPDATE
 * that assigns any other with 42501. A role's anchor is so a column it already updates: its grants are its world's,
 * and grizzle widens none for an anchor. A write's world (write/entry/precheck.ts WriteWorld) is one.
 */
export type Updater =
	| { readonly kind: "reality" }
	| { readonly kind: "role"; readonly updates: (relation: string, column: string) => boolean }

/** Reality, the tables' owner (`Updater`). */
export const reality: Updater = Object.freeze({ kind: "reality" })

/** The generation of `relation`'s table as `updater`'s UPDATEs meet it: its basis, its assignable columns those
 * `updater` may assign. */
const generationOf = (laws: LawModel, updater: Updater, relation: string): TableGeneration => {
	const basis = defined(
		laws.generations.get(relation),
		`the generation of the table ${relation} an UPDATE writes, a stored relation of the theory`
	)
	return tableGeneration(
		basis.stored,
		(column) =>
			basis.assignable.has(column) &&
			(updater.kind === "reality" || updater.updates(relation, column))
	)
}

/** Each table's generation as `updater`'s UPDATEs meet it, each relation's computed once, where a compilation first
 * asks for it. */
export const generations = (
	laws: LawModel,
	updater: Updater
): ((relation: string) => TableGeneration) => {
	const known = new Map<string, TableGeneration>()
	return (relation) =>
		known.getOrInsertComputed(relation, () => generationOf(laws, updater, relation))
}

/**
 * Each stored relation's table's generation as its owner's UPDATEs meet it, by the table `tableOf` names the relation's:
 * what a migration's UPDATEs, the backfill's (deploy/diff/backfill.ts) and a fill's (deploy/diff/diff.ts), are built
 * against.
 */
export const migrationGenerations = (
	laws: LawModel,
	tableOf: (relation: string) => ObjectName
): ((table: ObjectName) => TableGeneration) => {
	const relations = new Map(
		[...laws.generations.keys()].map((name) => [nameKey(tableOf(name)), name] as const)
	)
	const of = generations(laws, reality)
	return (table) =>
		of(
			defined(
				relations.get(nameKey(table)),
				`the table ${table.schema}.${table.name} an UPDATE writes is a stored relation's`
			)
		)
}
