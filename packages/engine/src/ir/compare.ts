import {
	mapNonEmpty,
	type NonEmptyReadonlyArray,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import { canonicalEquals } from "#compiler/core/canonical.ts"
import type { TypeSchema } from "#compiler/core/literal.ts"
import type { Direction } from "#compiler/core/order.ts"
import type { PhysicalNames } from "#compiler/ir/physical.ts"
import {
	baseOf,
	type NonIdentityCarrier,
	nonIdentityCarrierOf,
	type ScalarType,
	storedVarlena
} from "#compiler/ir/scalar.ts"
import type { Expr, FromItem, OrderItem, SelectCore, SetCore, Target } from "#compiler/sql/ast.ts"
import {
	and,
	asc,
	compareRows,
	desc,
	distinctCore,
	negativeZero,
	noNegativeZero,
	noNegativeZeroOver,
	or,
	provedCore,
	sameZeroSign,
	target,
	zeroSignOrder,
	zerosOfTwoSigns
} from "#compiler/sql/build.ts"

/** The installation's names a comparison's operator resolves through: the schema of each type an extension defines. */
export type OperatorNames = Pick<PhysicalNames, "vectorSchema">

/**
 * The schema of the operators that compare two values of `type`, by its base carrier: the schema of the extension that
 * defines the type, for a vector pgvector's; none for a builtin type or a domain over one, whose operators pg_catalog
 * holds. PostgreSQL resolves an operator spelled bare through the search_path, and the one grizzle sets
 * (sql/ast.ts closedSearchPath) holds pg_catalog and no extension's schema, so an operator outside pg_catalog is spelled
 * qualified, `a OPERATOR("vector_ext".=) b`, or no role that runs it finds it (42883).
 */
export const operatorSchemaOf = (
	names: OperatorNames,
	type: ScalarType
): TypeSchema | undefined => {
	const b = baseOf(type)
	switch (b.carrier) {
		case "vector":
			return names.vectorSchema
		case "int2":
		case "int4":
		case "int8":
		case "numeric":
		case "float4":
		case "float8":
		case "money":
		case "bool":
		case "uuid":
		case "date":
		case "inet":
		case "cidr":
		case "text":
		case "bytes":
		case "sha256":
		case "enUsAl2Key":
		case "code":
		case "bits":
		case "range4":
		case "range8":
		case "rangeDate":
		case "tsvector":
		case "exactInteger":
		case "exactMoney":
		case "variant":
			return undefined
	}
}

/** A comparison grizzle emits between two values of one column type. */
type ComparisonOperator = "=" | "<>" | "<" | "<=" | ">" | ">="

/** `left op right` at the operators of the schema `operators`, or pg_catalog's spelled bare for none. */
const compareAt = (
	op: ComparisonOperator,
	operators: TypeSchema | undefined,
	left: Expr,
	right: Expr
): Expr => ({ kind: "binary", op, left, right, schema: operators })

/** `left op right` for two values of `type`, at the operator its type resolves (`operatorSchemaOf`). */
export const typedCompare = (
	op: ComparisonOperator,
	type: ScalarType,
	left: Expr,
	right: Expr,
	names: OperatorNames
): Expr => compareAt(op, operatorSchemaOf(names, type), left, right)

/**
 * Type-aware equality for every comparison grizzle emits between two values of one column type.
 *
 * A match binding shared by two occurrences, a constant or parameter binding, a variable equality, a correlation, a
 * semi-join, attach, union or take stitch, a read-back's delivery check, the insert protocol's DO SELECT predicate and
 * inserted marker, a put's key, a family's keys and groups, a probe function's key and a deletion's key all compare two
 * values of one heading column, each at the operator its type resolves (`operatorSchemaOf`): over a vector the
 * extension's own B-tree operator, `a OPERATOR("vector_ext".=) b` (native float32 component equality, -0 = +0), and
 * over every other type the builtin operator, unqualified. Two stored and requested facts of one key compare as facts
 * (factEq, factNe): a put's payload, the insert protocol's exact repeat, an exact or displacing deletion's fields.
 *
 * A row comparison resolves each column's operator by name too (make_row_comparison_op), so a row that holds a column
 * whose operators are qualified is spelled as the comparisons it stands for: `(a, v) = (b, w)` is
 * `a = b AND v OPERATOR(<ext>.=) w`, and `(a, v) <> (b, w)` is `a <> b OR v OPERATOR(<ext>.<>) w`. The emitted SQL holds
 * no NULL, so the expansion is exact. A row of builtin columns alone stays one row comparison.
 */
export const typedEq = (type: ScalarType, left: Expr, right: Expr, names: OperatorNames): Expr =>
	typedCompare("=", type, left, right, names)

/**
 * Two rows of one heading compared column by column: each of `fields`, at least one, read as `left` and as `right`, of
 * its type.
 */
interface RowSides<F> {
	readonly fields: NonEmptyReadonlyArray<F>
	readonly typeOf: (field: F) => ScalarType
	readonly left: (field: F) => Expr
	readonly right: (field: F) => Expr
}

const rowCompare = <F>(op: "=" | "<>", sides: RowSides<F>, names: OperatorNames): Expr => {
	const { fields, typeOf, left, right } = sides
	const [only, ...more] = fields
	if (more.length === 0) {
		return typedCompare(op, typeOf(only), left(only), right(only), names)
	}
	if (fields.every((f) => operatorSchemaOf(names, typeOf(f)) === undefined)) {
		return compareRows(
			op,
			mapNonEmpty(fields, (f) => [left(f), right(f)] as const)
		)
	}
	const terms = mapNonEmpty(fields, (f) => typedCompare(op, typeOf(f), left(f), right(f), names))
	return op === "=" ? and(terms) : or(terms)
}

/** `(left) = (right)` over the fields; one field compares as a scalar. */
const rowEq = <F>(sides: RowSides<F>, names: OperatorNames): Expr => rowCompare("=", sides, names)

/** `(left) <> (right)` over the fields; one field compares as a scalar. */
const rowNe = <F>(sides: RowSides<F>, names: OperatorNames): Expr => rowCompare("<>", sides, names)

/** Each field of `sides` whose equality is no identity (ir/scalar.ts nonIdentityCarrierOf), a float's, with its carrier. */
const floatFields = <F>(
	sides: RowSides<F>
): ReadonlyArray<{ readonly field: F; readonly carrier: NonIdentityCarrier }> =>
	sides.fields.flatMap((field) => {
		const carrier = nonIdentityCarrierOf(sides.typeOf(field))
		return carrier === undefined ? [] : [{ field, carrier }]
	})

/**
 * Whether two rows of one heading are one fact, as its identity reads them (scalar/values/identity.ts canonicalText),
 * where a key compares them under its equality (rowEq): equal, each float field a zero of one sign where it is a zero,
 * since -0 and +0 are one key and two facts. A row of no float field compares as rowEq does.
 */
export const factEq = <F>(sides: RowSides<F>, names: OperatorNames): Expr => {
	const signs = floatFields(sides).map(({ field, carrier }) =>
		sameZeroSign(sides.left(field), sides.right(field), carrier)
	)
	return and([rowEq(sides, names), ...signs])
}

/**
 * Whether two values of `type` are one fact's field, as factEq compares each field of two facts: equal under the type's
 * equality and, for a float, zeros of one sign where they are zeros; a value of any other type compares as typedEq
 * does. A stored row's field checked against a fact's, an exact repeat's, an unchanged row's or a changed one's, reads
 * it (write/probe.ts Equal).
 */
export const factFieldEq = (
	type: ScalarType,
	left: Expr,
	right: Expr,
	names: OperatorNames
): Expr => factEq({ fields: [type], typeOf: (t) => t, left: () => left, right: () => right }, names)

/**
 * The value an UPDATE assigns each of the fields `sides.fields` of each stored row it reaches, `left` the stored row's and
 * `right` its fact's, where it reaches a row only where the two are two facts (factNe): each field that is the stored
 * row's own (factFieldEq) keeps the stored value itself, every other takes the fact's. PostgreSQL 19.0's heap_update
 * decides which columns changed by comparing raw datums (heapam.c HeapDetermineColumnsInfo, datumIsEqual), and its
 * toaster keeps an out-of-line value only where the new tuple holds the very pointer the old one did (toast_helper.c
 * toast_tuple_init): an equal value assigned afresh, inline and uncompressed, is a changed column to both, so an index
 * over it takes a new entry, the update is no heap-only tuple, and its TOAST chunks are written again. The stored value
 * is the stored datum, compressed or out of line as it stands, so no unchanged field is given a new one.
 *
 * Only a varlena's equal values can be two datums (ir/scalar.ts storedVarlena): a fixed-width value equal to the stored
 * one is its bytes, so it takes the fact's value as it is. A row of one field differs from its fact at that field, as
 * the UPDATE reaches it, so the field takes the fact's value.
 */
export const updatedValues = <F>(
	sides: RowSides<F>,
	names: OperatorNames
): ((field: F) => Expr) => {
	const { fields, typeOf, left, right } = sides
	if (fields.length === 1) {
		return right
	}
	return (f) => {
		const type = typeOf(f)
		return storedVarlena[baseOf(type).carrier]
			? {
					kind: "case",
					whens: [{ when: factFieldEq(type, left(f), right(f), names), result: left(f) }],
					else: right(f)
				}
			: right(f)
	}
}

/**
 * Whether a stored row is a fact other than the one an UPDATE writes over it (factNe), its fixed-width fields compared
 * before its varlena ones (ir/scalar.ts storedVarlena): PostgreSQL evaluates the comparison's OR left to right and stops
 * at the first field that differs, so a row whose fixed-width field changed is found changed before any varlena field
 * is read, and an unchanged varlena, compressed or out of line, is decompressed once, by the value the UPDATE assigns it
 * (`updatedValues`), not twice.
 */
export const changedRow = <F>(sides: RowSides<F>, names: OperatorNames): Expr =>
	factNe(
		{
			...sides,
			fields: sortNonEmpty(
				sides.fields,
				(a, b) =>
					Number(storedVarlena[baseOf(sides.typeOf(a)).carrier]) -
					Number(storedVarlena[baseOf(sides.typeOf(b)).carrier])
			)
		},
		names
	)

/** Whether two rows of one heading are two facts (factEq's negation): unequal, or a float field -0 in one and +0 in the other. */
export const factNe = <F>(sides: RowSides<F>, names: OperatorNames): Expr => {
	const signs = floatFields(sides).map(({ field, carrier }) =>
		zerosOfTwoSigns(sides.left(field), sides.right(field), carrier)
	)
	return or([rowNe(sides, names), ...signs])
}

/** One column of a set of facts as a statement reads it: its target and its type. */
export interface FactColumn {
	readonly target: Target
	readonly type: ScalarType
}

/**
 * Each float column's being -0 (sql/build.ts negativeZero), in column order: what a fact's identity adds to
 * PostgreSQL's equality, which holds -0 = 0 and every NaN one value. No NaN and no nonzero value is -0, so two rows of
 * equal columns agree on every sign exactly when factEq holds them one fact.
 */
const zeroSigns = (columns: ReadonlyArray<FactColumn>): ReadonlyArray<Expr> =>
	columns.flatMap((c) => {
		const carrier = nonIdentityCarrierOf(c.type)
		return carrier === undefined ? [] : [negativeZero(c.target.expr, carrier)]
	})

/**
 * The rows of `columns` over `from` where `where` holds, as a set of facts: two rows are one exactly when factEq holds
 * them one, equal and each float a zero of one sign where it is a zero, as their identity reads them
 * (scalar/values/identity.ts canonicalText). So a caller's -0 and +0 stay two facts, where SELECT DISTINCT, under
 * PostgreSQL's equality, keeps one of them, the one its plan meets first. Rows of no float column are SELECT DISTINCT
 * itself; rows holding one are grouped by every column and by each float's being -0 (zeroSigns), which splits no class
 * of PostgreSQL's equality but a zero's. A float in its canonical form, the zero a merge takes (check/merge.ts), is no
 * -0 in any row (sql/build.ts noNegativeZero), read as itself or as a derived table's column its query delivers in that
 * form (noNegativeZeroOver), so its sign splits nothing and is no term: rows whose every float is one are SELECT
 * DISTINCT too, whose ORDER BY leaves each such float's zero-sign key out (sql/print.ts queryOrder).
 */
export const factSet = (
	columns: NonEmptyReadonlyArray<FactColumn>,
	from: ReadonlyArray<FromItem>,
	where: ReadonlyArray<Expr>
): SetCore => {
	const targets = mapNonEmpty(columns, (c) => c.target)
	const signs = zeroSigns(columns.filter((c) => !noNegativeZeroOver(c.target.expr, from)))
	if (signs.length === 0) {
		return distinctCore(targets, from, where)
	}
	return {
		...provedCore("facts", targets, from, where),
		groupBy: [...targets.map((t) => t.expr), ...signs]
	}
}

/**
 * `edited`, a core whose targets a caller rewrote from `before`'s, position by position (a refined output's domain
 * cast, conservative/refined.ts castBody), grouped as it now reads where it is a set of facts (factSet): by its
 * targets as they now read, and by each zero sign it was grouped by, of a target as that target now reads. Grouping by
 * a target's old expression would leave the core grouped by an expression none of its targets is; a domain cast splits
 * no class of the facts' identity, so the rows the core delivers are the ones it delivered. Any other core is `edited`
 * as it is.
 */
export const regroupedFacts = <C extends SelectCore>(before: SelectCore, edited: C): C => {
	if (edited.distinct !== false || edited.rows !== "facts") {
		return edited
	}
	const signs = edited.groupBy.flatMap((term): ReadonlyArray<Expr> => {
		if (before.targets.some((t) => canonicalEquals(term, t.expr))) {
			return []
		}
		for (const [at, t] of before.targets.entries()) {
			const now = edited.targets[at]?.expr ?? t.expr
			for (const carrier of ["float4", "float8"] as const) {
				if (canonicalEquals(term, negativeZero(t.expr, carrier))) {
					return [negativeZero(now, carrier)]
				}
			}
		}
		return [term]
	})
	return { ...edited, groupBy: [...edited.targets.map((t) => t.expr), ...signs] }
}

/**
 * An operand of a set operation that compares facts, a fact difference (EXCEPT): its columns' targets, then each float
 * column's being -0 (zeroSigns), `signs` of them. The operation compares its operands' rows under PostgreSQL's
 * equality, which the signs refine to the facts' identity, so it holds two rows one exactly when factEq does: a stored
 * -0 is no repeat of a +0 beside it. Its reader takes the columns before the signs.
 */
export interface FactOperand {
	readonly targets: NonEmptyReadonlyArray<Target>
	readonly signs: number
}

/** `columns` as an operand of a set operation that compares facts (FactOperand). */
export const factOperand = (columns: NonEmptyReadonlyArray<FactColumn>): FactOperand => {
	const signs = zeroSigns(columns).map(target)
	const [first, ...rest] = mapNonEmpty(columns, (c) => c.target)
	return { targets: [first, ...rest, ...signs], signs: signs.length }
}

/** One column an ORDER BY over facts orders by (factOrderItems): its expression, its type and its direction. */
export interface FactOrderColumn {
	readonly expr: Expr
	readonly type: ScalarType
	readonly direction: Direction
}

/**
 * The ORDER BY keys that order a set of facts by `columns` in turn: each column's value, then each float column's zero
 * sign (sql/ast.ts OrderItem), in column order. Two facts some value orders keep PostgreSQL's order of them; two
 * whose every value ties differ at those columns only where one holds a float's -0 and the other +0, one value under
 * PostgreSQL's equality and two as a fact's identity reads them, and are ordered by those zeros, -0 first ascending
 * (scalar/values/identity.ts compareFacts). So columns that are a key of the facts, as their identity reads them, order
 * the facts totally. A column of no float is its value alone, and so is a float in its canonical form, no -0 in any
 * row (sql/build.ts noNegativeZero), as factSet groups it. A SELECT DISTINCT's rows take no zero-sign key, its ORDER BY
 * holding its targets alone (sql/print.ts ordersZeroSigns), so a set boundary that is ordered is a set of facts
 * (factSet).
 */
export const factOrderItems = (columns: ReadonlyArray<FactOrderColumn>): ReadonlyArray<OrderItem> =>
	factOrderKeys(columns).map((k) => k.item)

/**
 * The ORDER BY keys of `columns` (factOrderItems), each with the column it orders by: a reader that writes the keys over
 * other expressions of the same columns (a delivered statement read through a derived table, lower/template.ts) keeps
 * each key's column, never finding it again from the expression.
 */
export const factOrderKeys = <C extends FactOrderColumn>(
	columns: ReadonlyArray<C>
): ReadonlyArray<{ readonly column: C; readonly item: OrderItem }> => [
	...columns.map((c) => ({ column: c, item: c.direction === "asc" ? asc(c.expr) : desc(c.expr) })),
	...columns.flatMap((c) => {
		const carrier = nonIdentityCarrierOf(c.type)
		return carrier === undefined || noNegativeZero(c.expr)
			? []
			: [
					{
						column: c,
						item: zeroSignOrder(c.expr, carrier, c.direction === "asc" ? "ASC" : "DESC")
					}
				]
	})
]
