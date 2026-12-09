import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { ParamId } from "#compiler/core/ids.ts"
import { inputSetPlaceholder, type NodeOf, type PlaceholderInput } from "#compiler/ir/rel.ts"
import {
	arraysSource,
	type ColumnMap,
	factSetSelect,
	type LowerContext,
	type Lowerers,
	type NodeLowerer,
	nodeLabel,
	relationColumns,
	unchecked
} from "#compiler/lower/conservative/context.ts"
import type { ArraySlot, RelationColumn } from "#compiler/lower/conservative/types.ts"
import type { Expr, FromSource } from "#compiler/sql/ast.ts"
import { arrays, cast, col, unitRow } from "#compiler/sql/build.ts"

/**
 * The array placeholders a placeholder input reads, by what fills them: the declared relation parameter its caller
 * binds, or the write's member slot bind fills from the facts the write puts into the slot's relation, which only a
 * write statement has (LowerContext.member).
 */
const placeholdersOf = (
	node: NodeOf<"InputSet">,
	input: PlaceholderInput,
	cx: LowerContext,
	allocate: () => ReadonlyArray<RelationColumn>
): NonEmptyReadonlyArray<ArraySlot> => {
	switch (input.kind) {
		case "declared":
			return cx.params.relation(input.param, allocate)
		case "member":
			return cx.member(input.slot, input.relation, allocate, nodeLabel(node))
	}
}

/** One cell of a membership's row: the caller's value of a field, cast to its column's base type and collated as it. */
const rowCell = (value: Expr, column: RelationColumn): Expr => {
	const definition = column.definition
	const typed = cast(value, definition.type)
	return definition.collation === undefined
		? typed
		: { kind: "collate", expr: typed, collation: definition.collation }
}

/**
 * The FROM item of an InputSet under a fresh alias, and its columns by heading name: one array per column of the
 * input, its name and its base type.
 *
 * A declared relation parameter or a write's enumerated member slot is the rows of its arrays, one array placeholder
 * per column, read in lockstep in the select-list form (sql/print.ts):
 *
 *   SELECT DISTINCT r2.c1, r2.c2 FROM (SELECT pg_catalog.unnest($1::uuid[]) AS c1,
 *     pg_catalog.unnest($2::bigint[]) AS c2) AS r2
 *
 * Each array's element type is its column's base type (a closed id's smallint code), so no composite type is installed and
 * a declared domain is never applied at the input; a text column's array is collated pg_catalog.pg_c_utf8, like every
 * stored text column, so a recursion seeded from the input agrees with its step's collation, and a column whose type
 * has a typmod is cast back to it. The arrays' columns are the generated names of the input's columns, recorded in the
 * statement's slots, and every read of one parameter or member slot in a statement reads the same placeholders. The
 * host codec deduplicates the input and refuses null, but the conservative baseline relies on no codec and
 * deduplicates the input itself as the codec does, by fact identity (context.ts factSetSelect): 1.0 and 1.00 are one
 * value, and a float's -0 and +0 two facts, so a parameter relation is the same set of facts under every lowering.
 *
 * A write filter's membership row is the one-row VALUES of the values its caller names (LowerContext.membershipRow),
 * each cast to its column's base type and collated as the input's column would be, so the row means what an input of
 * its one fact would:
 *
 *   SELECT r2.c1, r2.c2 FROM (VALUES ("t"."doc"::uuid, "t"."user"::text COLLATE pg_catalog.pg_c_utf8)) AS r2(c1, c2)
 *
 * An input of no field is the unit relation, read by the unit marker. PostgreSQL spells neither an array nor a VALUES
 * of no column, so a placeholder input of no field is one row of no column per fact, the generated series of its count
 * (sql/print.ts), and a row of no field is the derived `(SELECT)`:
 *
 *   SELECT DISTINCT true FROM pg_catalog.generate_series(1::bigint, $1::bigint) AS r2
 *   SELECT DISTINCT true FROM (SELECT) AS r2
 */
export const inputSetSource = (node: NodeOf<"InputSet">, cx: LowerContext): InputSource => {
	const input = node.input
	switch (input.kind) {
		case "row":
			return rowSource(node, cx)
		case "bound":
			return boundSource(node, input.param, cx)
		case "declared":
		case "member":
			return arraysOf(node, input, cx)
	}
}

/**
 * The carrier of a relation parameter its ChangeSet binds to a query, under a fresh alias (InputSet `bound`): the rows
 * its call evaluated once before the first stratum of the part that bound it, a set of facts by their fill (write/carriers memberRows), each field
 * in the column the write program's carrier holds it in (LowerContext.boundRows), read from the transaction's settings
 * (write/carriers/carriers.ts carrierRead):
 *
 *   SELECT r2.c1 FROM (SELECT "u"."c1"::uuid FROM ROWS FROM (pg_catalog.unnest(pg_catalog.current_setting(
 *     'grizzle.__carrier_1_c1')::text[])) AS "u"("c1") OFFSET 0) AS r2("c1")
 */
const boundSource = (node: NodeOf<"InputSet">, param: ParamId, cx: LowerContext): InputSource => {
	const rows = cx.boundRows(param, nodeLabel(node))
	const alias = cx.relationAlias({ kind: "node", node: node.id })
	return {
		item: rows.scan(alias),
		map: new Map(node.heading.map((c) => [c.name, col(alias, rows.column(c.name))]))
	}
}

/** The FROM item of an InputSet and its columns by heading name. */
interface InputSource {
	readonly item: FromSource
	readonly map: ColumnMap
}

/** The arrays of a placeholder input's placeholders under a fresh alias (see `inputSetSource`). */
const arraysOf = (
	node: NodeOf<"InputSet">,
	input: PlaceholderInput,
	cx: LowerContext
): InputSource => {
	const origin = { kind: "param", param: inputSetPlaceholder(input) } as const
	const slots = placeholdersOf(node, input, cx, () =>
		relationColumns(
			node.heading,
			() => cx.supply.column(origin),
			(type) => cx.baseTypeRef(type),
			input.kind === "declared"
				? (column) => cx.arrayCheck(column.type, input.param, column.name)
				: unchecked
		)
	)
	const alias = cx.relationAlias(origin)
	return {
		item: arrays(arraysSource(slots), alias),
		map: new Map(slots[0].columns.map((c) => [c.name, col(alias, c.definition.name)]))
	}
}

/** The one-row VALUES of a membership's row under a fresh alias, the derived `(SELECT)` for a row of no field (see
 * `inputSetSource`). */
const rowSource = (node: NodeOf<"InputSet">, cx: LowerContext): InputSource => {
	const value = cx.membershipRow(nodeLabel(node))
	const origin = { kind: "node", node: node.id } as const
	const columns = relationColumns(
		node.heading,
		() => cx.supply.column(origin),
		(type) => cx.baseTypeRef(type),
		unchecked
	)
	const alias = cx.relationAlias(origin)
	return {
		item: isNonEmpty(columns)
			? {
					kind: "values",
					rows: [columns.map((c) => rowCell(value(c.name), c))],
					alias,
					columns: mapNonEmpty(columns, (c) => c.definition.name)
				}
			: unitRow(alias),
		map: new Map(columns.map((c) => [c.name, col(alias, c.definition.name)]))
	}
}

const lowerInputSet: NodeLowerer<"InputSet"> = (node, cx) => {
	const { item, map } = inputSetSource(node, cx)
	return factSetSelect(node.heading, map, [item])
}

/** This kind's entry of the conservative kind table (dispatch.ts). */
export const inputSetLowering: Lowerers<"InputSet"> = { InputSet: lowerInputSet }
