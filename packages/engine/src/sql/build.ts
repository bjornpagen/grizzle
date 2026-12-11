import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { canonicalEquals } from "#compiler/core/canonical.ts"
import { type DecimalParts, partsText } from "#compiler/core/decimal.ts"
import type {
	BuiltinTypeName,
	FiniteFloat,
	LiteralValue,
	TypeRef,
	TypeSchema
} from "#compiler/core/literal.ts"
import { compareStrings } from "#compiler/core/order.ts"
import type {
	AccessTag,
	Among,
	AmongBody,
	AmongOne,
	ArrayCheck,
	ArraysSource,
	BuiltinTypeRef,
	BinaryOperator,
	BuiltinFunctionName,
	Call,
	Collation,
	ColumnDef,
	ColumnDefinition,
	CompositeItem,
	CountStar,
	CreateFunction,
	CreateSecret,
	Cte,
	CteBody,
	DomainConstraint,
	Expr,
	FromItem,
	FromSource,
	FunctionName,
	FunctionRef,
	IndexKey,
	LateralReads,
	LateralHolds,
	DerivedTable,
	ManifestAlterTable,
	ObjectName,
	OctetExtent,
	OperandBody,
	OperandCore,
	OperandSelect,
	OrderedUse,
	OrderItem,
	RowCount,
	WithClause,
	PlStatement,
	QualifiedFunctionRef,
	RowOperator,
	RowsProof,
	Select,
	SelectBody,
	SelectCore,
	SetArm,
	SetCore,
	SetOperand,
	SetOperation,
	SourceRows,
	BuiltInside,
	CorrelatedQuery,
	CorrelatedScope,
	Target,
	ValuePlaceholder,
	WindowSpec
} from "#compiler/sql/ast.ts"
import {
	isSetBody,
	isSetQuery,
	secretColumn,
	selectColumns,
	typeCompression
} from "#compiler/sql/ast.ts"

/**
 * Constructors for the SQL AST (ast.ts). Plain functions returning plain data, so a lowering reads as the SQL it
 * emits. Each constructor states every clause it does not take as none: an empty list, false, or undefined. A caller
 * that needs one of those clauses spreads the constructed node and states it, as in `{ ...select(body), limit }`.
 */
export const builtinType = (name: BuiltinTypeName): BuiltinTypeRef => ({
	kind: "builtin",
	name,
	array: false
})

/** numeric(p, s). Plain numeric is types.numeric. */
export const numericType = (precision: number, scale: number): TypeRef => ({
	kind: "builtin",
	name: "numeric",
	precision,
	scale,
	array: false
})

/**
 * A type of the installation's or the vector extension's schema, with its typmod: empty for none, [n] for vector(n).
 * Its schema is a TypeSchema, which only the doors naming those schemas mint, so no named type sits in pg_catalog.
 */
export const namedType = (
	schema: TypeSchema,
	name: string,
	typmod: ReadonlyArray<number>
): TypeRef => ({
	kind: "named",
	schema,
	name,
	typmod,
	array: false
})

/**
 * Whether two type references name one type: the same variant with the same fields, typmod and array dimension
 * included. A type's identity is its structure, never its printed spelling.
 */
export const sameTypeRef = (a: TypeRef, b: TypeRef): boolean => {
	switch (a.kind) {
		case "builtin":
			return b.kind === "builtin" && canonicalEquals(a, b)
		case "named":
			return (
				b.kind === "named" &&
				a.schema === b.schema &&
				a.name === b.name &&
				a.array === b.array &&
				a.typmod.length === b.typmod.length &&
				a.typmod.every((m, i) => m === b.typmod[i])
			)
	}
}

/**
 * The type an expression is typed at as written, before any operator reads it: a placeholder's, a literal's, a cast's
 * and a composite's, each of which the printer states (sql/print.ts printLiteral), through a collation, and a column's
 * as `column` reads it; none for any other expression, whose type the operator or function its operands resolve
 * decides.
 */
export const typeAsWritten = (
	e: Expr,
	column: (c: Extract<Expr, { readonly kind: "column" }>) => TypeRef | undefined
): TypeRef | undefined => {
	switch (e.kind) {
		case "param":
		case "literal":
		case "cast":
		case "composite":
			return e.type
		case "collate":
			return typeAsWritten(e.expr, column)
		case "column":
			return column(e)
		case "excluded":
		case "returning":
		case "clock":
		case "access":
		case "binary":
		case "negate":
		case "and":
		case "or":
		case "not":
		case "isNotNull":
		case "isTrue":
		case "between":
		case "inList":
		case "equalsAny":
		case "among":
		case "exists":
		case "subquery":
		case "array":
		case "rowCompare":
		case "imageDiffers":
		case "rowJson":
		case "case":
		case "simpleCase":
		case "exhaustiveCase":
		case "greatest":
		case "least":
		case "coalesce":
		case "call":
		case "domainValue":
		case "user":
		case "plVar":
		case "plSpecial":
		case "field":
		case "regclass":
		case "complement":
		case "lowerAscii":
		case "nullif":
		case "subscript":
		case "attribute":
			return undefined
	}
}

export const types = {
	smallint: builtinType("smallint"),
	integer: builtinType("integer"),
	bigint: builtinType("bigint"),
	numeric: builtinType("numeric"),
	real: builtinType("real"),
	double: builtinType("double precision"),
	boolean: builtinType("boolean"),
	text: builtinType("text"),
	uuid: builtinType("uuid"),
	date: builtinType("date"),
	inet: builtinType("inet"),
	cidr: builtinType("cidr"),
	bytea: builtinType("bytea"),
	/** A search document, pg_catalog's tsvector (ir/search.ts). */
	tsvector: builtinType("tsvector"),
	/** A text search configuration, pg_catalog's regconfig, the type a configuration's name is read as. */
	regconfig: builtinType("regconfig"),
	/** pg_catalog's one-byte "char", the type of a search document's weight label. */
	char: builtinType("char"),
	/** A range of time, which a zone's wall clock reads an instant's milliseconds into (physical/ddl/library.ts). */
	interval: builtinType("interval"),
	jsonb: builtinType("jsonb"),
	/** A transaction's 64-bit id, pg_current_xact_id()'s, which a sealed unit's founding table holds its founder by
	 * (physical/ddl/seal.ts). */
	xid8: builtinType("xid8"),
	/** A row's tuple id, its ctid's type, at which a stored relation's upkeep deletes each row it finds stale
	 * (physical/ddl/rules.ts upkeepBlock). */
	tid: builtinType("tid"),
	money: builtinType("money"),
	int4range: builtinType("int4range"),
	int8range: builtinType("int8range"),
	daterange: builtinType("daterange"),
	record: builtinType("record"),
	/** bit(n): a set over a roster, one bit per code it has minted, padded to whole bytes. */
	bit: (length: number): TypeRef => ({
		kind: "builtin",
		name: "bit",
		length,
		array: false
	}),
	/** bit varying: a roster's live codes, and a closed relation's row of a prefix (physical/ddl/library.ts closedRow). */
	varbit: builtinType("bit varying"),
	/** bigint[]: a closed relation's constant, its cells' thresholds or its payloads (ir/cells.ts Constant). */
	codes: {
		kind: "builtin",
		name: "bigint",
		array: true
	} satisfies TypeRef,
	/** name, or name[]: a roster's names constant's element, or the constant. */
	name: (array: boolean): TypeRef => ({
		kind: "builtin",
		name: "name",
		array
	})
} as const

export const objectName = (schema: string, name: string): ObjectName => ({ schema, name })

/**
 * The array type over `type`, the element type of an array literal or a dictionary: every type but bit(n), whose
 * arrays grizzle never names (a set is typed by its roster's bits domain, a named type), is undefined for it.
 */
export const arrayOf = (type: TypeRef): TypeRef | undefined => {
	switch (type.kind) {
		case "named":
			return { ...type, array: true }
		case "builtin":
			return type.name === "bit" ? undefined : { ...type, array: true }
	}
}

/** The function a CREATE FUNCTION creates, as GRANT, REVOKE and DROP name it. */
export const functionNameOf = (fn: Pick<CreateFunction, "name" | "params">): FunctionName => ({
	...fn.name,
	args: fn.params.map((p) => p.type)
})

/** The fixed collation of every collatable column and expression. */
export const cUtf8Collation: Collation = { schema: "pg_catalog", name: "pg_c_utf8" }

/** An array checked by nothing beyond its element type (sql/ast.ts ArrayCheck). */
export const baseCheck: ArrayCheck = Object.freeze({ kind: "base" })

/**
 * A column of a relation input, a context source or a write's carrier: builtin text names the fixed collation like a
 * stored column, and no other type takes one.
 */
export const columnDefinition = (name: string, type: TypeRef): ColumnDefinition => ({
	name,
	type,
	collation: type.kind === "builtin" && type.name === "text" ? cUtf8Collation : "default"
})

/**
 * The ALTER TABLE that states lz4 on each of `columns` of `table` (sql/ast.ts AlterTableAction setCompression), none
 * where `columns` is empty: the compression of a table whose statement declares no column's (CREATE TABLE ... AS), stated in its object's statements right after the table, as a CREATE TABLE states its columns'.
 */
export const compressionsStated = (
	table: ObjectName,
	columns: ReadonlyArray<string>
): ReadonlyArray<ManifestAlterTable> =>
	isNonEmpty(columns)
		? [
				{
					kind: "alterTable",
					table,
					actions: mapNonEmpty(columns, (column) => ({ kind: "setCompression", column }))
				}
			]
		: []

/**
 * A secret table's creation (sql/ast.ts CreateSecret): its CREATE TABLE ... AS, then its one column's COMPRESSION lz4,
 * stated like every compressible column's. Its one row is a 32-byte key, never toasted, so the row the AS writes
 * before the ALTER is the same under either method.
 */
export const secretCreated = (
	table: ObjectName
): readonly [CreateSecret, ...ReadonlyArray<ManifestAlterTable>] => [
	{ kind: "createSecret", table },
	...compressionsStated(table, [secretColumn])
]

/** A table's column of a builtin type, written by its caller: its definition (columnDefinition) and the compression
 * its type takes (sql/ast.ts typeCompression). */
export const builtinColumn = (name: string, type: BuiltinTypeRef): ColumnDef => ({
	...columnDefinition(name, type),
	compression: typeCompression(type),
	generated: { kind: "plain" }
})

export const col = (table: string, column: string): Expr => ({ kind: "column", table, column })

/** An unqualified column: inside DDL, or an output a set operation's ORDER BY names. */
export const tableCol = (column: string): Expr => ({ kind: "column", table: undefined, column })

/** The value placeholder `$<number>::<type>` of a slot no lowering allocates: a function's argument, the ledger's. */
export const param = (number: number, type: TypeRef): Expr => ({
	kind: "param",
	slot: positionalValue(number),
	type
})

/** The value placeholder `$<n>::<type>` of a lowering's slot `slot`, $n its number (sql/ast.ts ValuePlaceholder). */
export const slotParam = (slot: ValuePlaceholder, type: TypeRef): Expr => param(slot.number, type)

/** The positional value placeholder $<number>. */
export const positionalValue = (number: number): ValuePlaceholder => ({
	placeholder: "value",
	number
})

/** Whether u is a finite double other than -0: the finite float arm's whole domain, and lit.float's one way to make one. */
const isFiniteFloat = (u: unknown): u is FiniteFloat =>
	typeof u === "number" && Number.isFinite(u) && !Object.is(u, -0)

/** A finite double other than -0 is a float literal; NaN, either infinity and -0 are spelled as specials. */
const floatValue = (value: number): LiteralValue => {
	if (isFiniteFloat(value)) {
		return { kind: "float", value }
	}
	return Number.isNaN(value)
		? { kind: "floatSpecial", value: "NaN" }
		: value === Number.POSITIVE_INFINITY
			? { kind: "floatSpecial", value: "Infinity" }
			: value === Number.NEGATIVE_INFINITY
				? { kind: "floatSpecial", value: "-Infinity" }
				: { kind: "floatSpecial", value: "-0" }
}

/** Each literal states its type: a boolean is typed boolean, and every other literal the type its caller names. */
export const lit = {
	bool: (value: boolean): Expr => ({
		kind: "literal",
		value: { kind: "bool", value },
		type: types.boolean
	}),
	int: (value: bigint | number, type: TypeRef): Expr => ({
		kind: "literal",
		value: { kind: "int", value: BigInt(value) },
		type
	}),
	decimal: (value: DecimalParts, type: TypeRef): Expr => ({
		kind: "literal",
		value: { kind: "decimal", value: partsText(value) },
		type
	}),
	float: (value: number, type: TypeRef): Expr => ({
		kind: "literal",
		value: floatValue(value),
		type
	}),
	text: (value: string, type: TypeRef): Expr => ({
		kind: "literal",
		value: { kind: "text", value },
		type
	}),
	/** A bit string's literal, its hex digits (core/hex.ts) cast to `type`: X'<hex>'::type. */
	bits: (hex: string, type: TypeRef): Expr => ({
		kind: "literal",
		value: { kind: "bits", hex },
		type
	})
} as const

export const cast = (expr: Expr, type: TypeRef): Expr => ({ kind: "cast", expr, type })

/**
 * `expr` as a column of `type` holds it: builtin text collated pg_catalog.pg_c_utf8, as every stored text and every
 * column definition is (columnDefinition), and every other type as it is. A value with no column of its own, a
 * parameter or a literal, has the database's default collation otherwise, so a recursive CTE whose seed reads one and
 * whose step reads a stored column is refused by PostgreSQL (42P21), and an array of the caller's rows would compare
 * under another collation than the table it is matched with.
 */
export const asColumn = (expr: Expr, type: TypeRef): Expr =>
	type.kind === "builtin" && type.name === "text"
		? { kind: "collate", expr, collation: cUtf8Collation }
		: expr

export const binary = (op: BinaryOperator, left: Expr, right: Expr): Expr => ({
	kind: "binary",
	op,
	left,
	right,
	schema: undefined
})
export const eq = (left: Expr, right: Expr): Expr => binary("=", left, right)

/**
 * `expr` at the values `points`: the equality with a point of one, so a condition of one value has one spelling, `=`, of
 * one text, deparse and identity, whichever spelling its source wrote (an IN list of one item, a BETWEEN of one bound
 * twice); `many` the condition of two or more.
 */
const atPoints = (
	expr: Expr,
	points: NonEmptyReadonlyArray<Expr>,
	many: (points: readonly [Expr, Expr, ...Array<Expr>]) => Expr
): Expr => {
	const [first, second, ...rest] = points
	return second === undefined ? eq(expr, first) : many([first, second, ...rest])
}

/**
 * `expr IN (items)`, its items the points it holds: a literal or a placeholder, one value an evaluation, held once by
 * its text (`distinctConjuncts`), every other item as often as it is written (a VOLATILE call's evaluations may
 * differ), so a list of one value written twice is that value's equality (`atPoints`), as PostgreSQL parses and stores
 * `expr IN (item)` (parse_expr.c transformAExprIn), and an IN list of more.
 */
export const isIn = (expr: Expr, items: NonEmptyReadonlyArray<Expr>): Expr =>
	atPoints(
		expr,
		[
			items[0],
			...distinctConjuncts(items, (e) => e.kind !== "literal" && e.kind !== "param").slice(1)
		],
		(list) => ({ kind: "inList", expr, list, not: false })
	)

/**
 * `expr BETWEEN low AND high`, its bounds the range's points: one where they are one expression (`distinctConjuncts`,
 * by text, a bound that holds a VOLATILE call, `opaque`, each evaluation of which may differ, two), the equality with it
 * (`atPoints`), since x >= a AND x <= a holds exactly where x = a under one B-tree operator family's order.
 */
export const between = (expr: Expr, low: Expr, high: Expr, opaque: (e: Expr) => boolean): Expr =>
	atPoints(expr, [low, ...distinctConjuncts([low, high], opaque).slice(1)], () => ({
		kind: "between",
		expr,
		low,
		high,
		not: false
	}))
export const ne = (left: Expr, right: Expr): Expr => binary("<>", left, right)
export const lt = (left: Expr, right: Expr): Expr => binary("<", left, right)
export const le = (left: Expr, right: Expr): Expr => binary("<=", left, right)
export const gt = (left: Expr, right: Expr): Expr => binary(">", left, right)
export const ge = (left: Expr, right: Expr): Expr => binary(">=", left, right)

/** AND of one operand is that operand; of several, one n-ary node. */
export const and = (args: NonEmptyReadonlyArray<Expr>): Expr =>
	args.length === 1 ? args[0] : { kind: "and", args }
export const or = (args: NonEmptyReadonlyArray<Expr>): Expr =>
	args.length === 1 ? args[0] : { kind: "or", args }
export const not = (expr: Expr): Expr => ({ kind: "not", expr })

/** A LIMIT or an OFFSET of `count` rows. */
export const rowCount = (count: Expr): RowCount => ({ kind: "count", count })

/** A LIMIT `expr` with the index order its shape states of its level (sql/ast.ts AccessTag), printed as `expr` alone. */
export const accessed = (access: AccessTag, expr: Expr): RowCount =>
	rowCount({ kind: "access", access, expr })

/**
 * The LIMIT of a level whose ORDER BY a shape reads from an index (AccessTag `ordered`): `limit`, stating so where the
 * level orders its rows at all.
 */
export const orderedLimit = (
	use: OrderedUse,
	orderBy: ReadonlyArray<OrderItem>,
	limit: Expr
): RowCount => (isNonEmpty(orderBy) ? accessed({ kind: "ordered", use }, limit) : rowCount(limit))

/**
 * A filter's conjuncts as one conjunct of a wider filter: their AND, which the printer parenthesizes beside the wider
 * filter's other conjuncts by precedence, none for the empty list, which keeps every row.
 */
export const nestedConjuncts = (conjuncts: ReadonlyArray<Expr>): ReadonlyArray<Expr> =>
	isNonEmpty(conjuncts) ? [and(conjuncts)] : []

/** Two rows compared place by place, `(l1, l2) op (r1, r2)`, each of `pairs` the items at one place. */
export const compareRows = (
	op: RowOperator,
	pairs: NonEmptyReadonlyArray<readonly [Expr, Expr]>
): Expr => ({
	kind: "rowCompare",
	op,
	pairs
})

/** Whether two rows' binary images differ, `record_image_ne(ROW(old...), ROW(new...))`, each of `pairs` one place's. */
export const imageDiffers = (pairs: NonEmptyReadonlyArray<readonly [Expr, Expr]>): Expr => ({
	kind: "imageDiffers",
	pairs
})

/** A row of `items` as a JSON object of them, `to_jsonb((a, b))`. */
export const rowJson = (items: NonEmptyReadonlyArray<Expr>): Expr => ({ kind: "rowJson", items })

/** A row of `items` cast to the composite type `type`, `(a, b)::type`: one value of the type. */
export const composite = (items: NonEmptyReadonlyArray<CompositeItem>, type: TypeRef): Expr => ({
	kind: "composite",
	items,
	type
})

/**
 * The claim behind heldInside, unchecked: `held` is what a sub-link holds (BuiltInside), which only the sub-link builders
 * and rewrittenInside make it.
 */
const claimedInside: <T extends object>(held: T) => asserts held is BuiltInside<T> = () => undefined

/** `held` as what a sub-link holds (BuiltInside): the sub-link builders' and rewrittenInside's alone. */
const heldInside = <T extends object>(held: T): BuiltInside<T> => {
	claimedInside(held)
	return held
}

/**
 * What the sub-link that holds `of` holds, rewritten by `rewrite` (a transform's, a binding's): built in the scope its
 * builder took (CorrelatedScope), as `of` was, so the rewrite is the query of that sub-link too.
 */
export const rewrittenInside = <T extends object>(
	of: BuiltInside<T>,
	rewrite: (held: T) => NoInfer<T>
): BuiltInside<T> => heldInside(rewrite(of))

/**
 * EXISTS (<query>): whether the query `child` builds in the scope inside the sub-link (`inside`, CorrelatedScope) holds a
 * row. Every sub-link builder takes its query so, never a query built outside it.
 */
export const exists = <S extends CorrelatedScope>(
	inside: S,
	child: (inside: S) => OperandSelect
): Expr => ({ kind: "exists", query: heldInside(child(inside)), not: false })

/** COALESCE(value, …, otherwise): the first of `args` that is not NULL. */
export const firstNonNull = (args: NonEmptyReadonlyArray<Expr>): Expr => ({
	kind: "coalesce",
	args
})
/** NOT EXISTS (<query>), its query built inside the sub-link as `exists`'s is. */
export const notExists = <S extends CorrelatedScope>(
	inside: S,
	child: (inside: S) => OperandSelect
): Expr => ({ kind: "exists", query: heldInside(child(inside)), not: true })

/** (<query>): the one value of the query of one row and one column `child` builds inside the sub-link (`exists`). */
export const subquery = <S extends CorrelatedScope>(
	inside: S,
	child: (inside: S) => OperandSelect
): Expr => ({ kind: "subquery", query: heldInside(child(inside)) })

/**
 * A membership (sql/ast.ts Among) of the columns and rows `body` builds inside the sub-link it is printed as
 * (`amongCondition`), as `exists` builds its query.
 */
export const amongInside = <S extends CorrelatedScope, B extends AmongBody>(
	inside: S,
	body: (inside: S) => B
): BuiltInside<B> => heldInside(body(inside))

/** ARRAY(<query>): the values of the set of rows of one column `child` builds inside the sub-link (`exists`). */
export const arrayInside = <S extends CorrelatedScope>(
	inside: S,
	child: (inside: S) => Select
): Expr => ({
	kind: "array",
	query: heldInside(child(inside))
})

/** A plain call of a function of its arguments: no DISTINCT, ORDER BY, WITHIN GROUP or OVER. */
const plainCall = (fn: FunctionRef, args: ReadonlyArray<Expr>): Call => ({
	kind: "call",
	fn,
	args,
	star: false,
	distinct: false,
	orderBy: [],
	withinGroup: [],
	over: undefined
})

export const call = (name: BuiltinFunctionName, args: ReadonlyArray<Expr>): Call =>
	plainCall({ kind: "builtin", name }, args)

/** The order an aggregated array holds its rows in: none anyone reads, or `by`'s. */
export type RowsOrder =
	| { readonly kind: "unordered" }
	| { readonly kind: "ordered"; readonly by: NonEmptyReadonlyArray<OrderItem> }

/** `array_agg(value [ORDER BY order])`, bare: the one spelling of the aggregate, for `rowsArray` and `groupArray`. */
const arrayAggregate = (value: Expr, order: RowsOrder): Call => ({
	...plainCall({ kind: "arrayAgg" }, [value]),
	orderBy: orderItemsOf(order)
})

/** The ORDER BY items `order` states: `by`'s, or none. */
const orderItemsOf = (order: RowsOrder): ReadonlyArray<OrderItem> => {
	switch (order.kind) {
		case "unordered":
			return []
		case "ordered":
			return order.by
	}
}

/**
 * The array of `value` over the rows of an ungrouped query, in `order`, of the array type `array`, its empty answer
 * stated: `COALESCE(array_agg(value [ORDER BY order]), '{}'::array)`, the empty array where the query reads no row,
 * never NULL. Every array an ungrouped query aggregates is this one constructor's, so none prints a bare array_agg,
 * whose answer over no row is NULL; the printer refuses one that does (sql/print.ts coreClauses).
 */
export const rowsArray = (value: Expr, array: TypeRef, order: RowsOrder): Expr =>
	firstNonNull([arrayAggregate(value, order), lit.text("{}", array)])

/**
 * The array of `value` over a group's rows, in `order`: `array_agg(value [ORDER BY order])`, bare, which stands only in
 * a grouped core's targets or HAVING, where every group holds a row, so it is never NULL there; the printer refuses it
 * in an ungrouped core (sql/print.ts coreClauses).
 */
export const groupArray = (value: Expr, order: RowsOrder): Call => arrayAggregate(value, order)

/** The comparison each octet extent holds a value's octet_length to its bytes by (sql/ast.ts OctetExtent). */
const octetComparison: {
	readonly [E in OctetExtent]: (length: Expr, bytes: Expr) => Expr
} = { exactly: eq, atMost: le }

/**
 * The predicate a domain's CHECK holds of a present VALUE (sql/ast.ts DomainConstraint): a `check`'s own; an `octets`
 * one's, `octet_length(VALUE) = <bytes>` or `<= <bytes>`. The one derivation of a CHECK's text, its names and its
 * scope, from the constraint as stated.
 */
export const domainPredicate = (c: DomainConstraint): Expr => {
	switch (c.kind) {
		case "check":
			return c.predicate
		case "octets":
			return octetComparison[c.extent](
				call("octet_length", [{ kind: "domainValue" }]),
				lit.int(c.bytes, types.integer)
			)
	}
}

/** A call of a function of a named schema, its reference stating the volatility its declaration gives it. */
export const qualifiedCall = (fn: QualifiedFunctionRef, args: ReadonlyArray<Expr>): Call =>
	plainCall(fn, args)

/** count(*) without FILTER or OVER. */
export const countStar = (): CountStar => ({
	kind: "call",
	fn: { kind: "builtin", name: "count" },
	args: [],
	star: true,
	filter: undefined,
	over: undefined
})

/** A window of its partition and its order, with no explicit frame. */
export const windowOf = (
	partitionBy: ReadonlyArray<Expr>,
	orderBy: ReadonlyArray<OrderItem>
): WindowSpec => ({
	partitionBy,
	orderBy,
	frame: undefined
})

export const asc = (expr: Expr): OrderItem => ({ expr, direction: "ASC", zeroSign: "none" })
export const desc = (expr: Expr): OrderItem => ({ expr, direction: "DESC", zeroSign: "none" })

/** `item` in the other direction: a backward read's key, whatever the key orders by. */
export const reversedItem = (item: OrderItem): OrderItem => ({
	...item,
	direction: item.direction === "ASC" ? "DESC" : "ASC"
})

const integer = (value: number): Expr => lit.int(value, types.integer)

/** get_byte(float8send(x), i): byte i of a double's IEEE 754 bits, most significant first, an integer 0..255. */
const bitsByte = (x: Expr, i: number): Expr =>
	call("get_byte", [call("float8send", [x]), integer(i)])

/**
 * Byte 0 of a float's bits, its sign bit first: of a zero, 128 for -0 and 0 for +0. A real's is its double's, every
 * binary32 value exact in binary64, its sign kept.
 */
const signByte = (x: Expr, carrier: "float4" | "float8"): Expr =>
	bitsByte(carrier === "float4" ? cast(x, types.double) : x, 0)

/**
 * The encoding a digest travels in between the shell and its bytea column: lowercase hex, the spelling every
 * fingerprint and file digest the shell holds is in (snapshot.json, meta.json; core/sha256.ts sha256Hex), rendered at
 * this boundary from the 32 bytes the column stores.
 *
 * @formatConstant PostgreSQL 19's encode and decode format name for hexadecimal
 */
const hexEncoding = "hex"

/**
 * The bytes a digest's hex spells, `decode(<hex>, 'hex')`: how a fingerprint or a file's digest enters its column, and a
 * digest literal its bytes.
 */
export const digestOfHex = (hex: Expr): Expr =>
	call("decode", [hex, lit.text(hexEncoding, types.text)])

/** A digest column's bytes as their hex, `encode(<digest>, 'hex')`: how a rows statement reads one back. */
export const hexOfDigest = (digest: Expr): Expr =>
	call("encode", [digest, lit.text(hexEncoding, types.text)])

/** A float carrier's SQL type: a float4's `real`, a float8's `double precision`. */
export const floatType = (carrier: "float4" | "float8"): TypeRef =>
	carrier === "float4" ? types.real : types.double

/** A float type's +0, a literal of its SQL type. */
const floatZero = (carrier: "float4" | "float8"): Expr => lit.float(0, floatType(carrier))

/**
 * Of two floats PostgreSQL's equality holds equal, whether they are one value, as a fact's identity reads them: either
 * is no zero, or both are zeros of one sign. PostgreSQL stops at the first operand of OR that holds, so a nonzero value
 * reads no bits.
 */
export const sameZeroSign = (a: Expr, b: Expr, carrier: "float4" | "float8"): Expr =>
	or([ne(a, floatZero(carrier)), eq(signByte(a, carrier), signByte(b, carrier))])

/**
 * Whether a float is -0: a zero whose sign byte is set. NaN, the infinities and every other value are not, so the
 * zero's sign is all it adds to PostgreSQL's equality, which holds every NaN equal and -0 = 0.
 */
export const negativeZero = (x: Expr, carrier: "float4" | "float8"): Expr =>
	and([eq(x, floatZero(carrier)), ne(signByte(x, carrier), integer(0))])

/**
 * Whether `x` is no -0 in any row: a float plus the literal +0, a float's canonical form
 * (lower/conservative/expr/ops.ts canonicalForm), which IEEE 754 makes +0 of either zero (-0 + +0 is +0) and leaves
 * every other value as it is. Its zero sign is the same in every row, so no term of a fact's identity (ir/compare.ts
 * factSet, factOrderItems).
 */
export const noNegativeZero = (x: Expr): boolean =>
	x.kind === "binary" &&
	x.op === "+" &&
	x.schema === undefined &&
	x.right.kind === "literal" &&
	x.right.value.kind === "float" &&
	x.right.value.value === 0

/**
 * Whether `x`, read in a core over `from`, is no -0 in any row: a float's canonical form (noNegativeZero), or a column
 * of a derived table of `from` whose query is one core that delivers it in that form, the expression PostgreSQL reads
 * the column as once it pulls the derived table up (prepjointree.c pull_up_simple_subquery). One level: a column its
 * core delivers as another derived table's column is not followed. A set of facts (ir/compare.ts factSet) and an ORDER
 * BY (sql/print.ts queryOrder) read a float's zero sign by it.
 */
export const noNegativeZeroOver = (x: Expr, from: ReadonlyArray<FromItem>): boolean => {
	if (noNegativeZero(x)) {
		return true
	}
	if (x.kind !== "column" || x.table === undefined) {
		return false
	}
	const sources = from.flatMap((item): ReadonlyArray<FromSource> =>
		item.kind === "joins" ? [item.first, ...item.steps.map((s) => s.source)] : [item]
	)
	for (const source of sources) {
		if (source.kind !== "derived" || source.alias !== x.table) {
			continue
		}
		const { query } = source
		const delivered =
			query.body.kind === "core"
				? query.body.targets[selectColumns(query).indexOf(x.column)]
				: undefined
		return delivered !== undefined && noNegativeZero(delivered.expr)
	}
	return false
}

/**
 * What a float's zero-sign key orders by (sql/ast.ts OrderItem): whether `x` is no -0, false first, so ascending
 * -0 before +0 and every other value, the zeros' order a fact's identity reads (scalar/values/identity.ts
 * compareFacts). It reads the sign bit through float8send, never a quotient: 1/x raises on a zero.
 */
export const zeroSignTerm = (x: Expr, carrier: "float4" | "float8"): Expr =>
	not(negativeZero(x, carrier))

/** The zero-sign key of `x`, a float of `carrier`, in `direction` (sql/ast.ts OrderItem). */
export const zeroSignOrder = (
	x: Expr,
	carrier: "float4" | "float8",
	direction: OrderItem["direction"]
): OrderItem => ({ expr: x, direction, zeroSign: carrier })

/** Whether two floats are zeros of two signs, -0 and +0: equal under PostgreSQL's equality and two values. */
export const zerosOfTwoSigns = (a: Expr, b: Expr, carrier: "float4" | "float8"): Expr =>
	and([
		eq(a, floatZero(carrier)),
		eq(b, floatZero(carrier)),
		ne(signByte(a, carrier), signByte(b, carrier))
	])

/** The biased exponent field e of a double's bits, 0..2047: byte 0's low 7 bits, then byte 1's high 4. */
const exponentField = (x: Expr): Expr =>
	binary(
		"+",
		binary("*", binary("%", bitsByte(x, 0), integer(128)), integer(16)),
		binary("/", bitsByte(x, 1), integer(16))
	)

/**
 * The bytes float8send writes of a double: its IEEE 754 binary64 bits, most significant first.
 *
 * @formatConstant IEEE 754 binary64: 8 bytes
 */
const binary64Bytes = 8

/** The 52-bit fraction field of a double's bits, a bigint: byte 1's low 4 bits, then bytes 2 to 7. */
const fractionField = (x: Expr): Expr => {
	let field = cast(binary("%", bitsByte(x, 1), integer(16)), types.bigint)
	for (let i = 2; i < binary64Bytes; i++) {
		field = binary("+", binary("*", field, integer(256)), bitsByte(x, i))
	}
	return field
}

/** The value of a finite double's sign: -1 below zero, else 1 (-0 is zero, whose exact value has no sign). */
const signOf = (x: Expr): Expr => ({
	kind: "case",
	whens: [{ when: lt(x, lit.float(0, types.double)), result: integer(-1) }],
	else: integer(1)
})

/** power(base::numeric, exponent::numeric) over an integer exponent, which PostgreSQL computes exactly. */
const exactPower = (base: number, exponent: Expr): Expr =>
	call("power", [lit.int(base, types.numeric), cast(exponent, types.numeric)])

/**
 * The exact numeric value of a double precision expression. Its bits, read through float8send, are a sign, an
 * exponent e and a significand M (with the implicit bit when e > 0). The value M · 2^P, P = max(e, 1) - 1075, is
 * written as the text of M · 2^max(P, 0) · 5^max(-P, 0), signed, with the exponent min(P, 0), so numeric_in reads it
 * with no rounding at any scale (power(10, P) rounds past NUMERIC_MAX_DISPLAY_SCALE = 1000). NaN and the infinities
 * are numeric's own.
 *
 * It is written inline, every use of the argument repeated, because an installed function is an object to name,
 * grant, migrate and check for drift, and a non-inlined SQL function costs forty times as much per row.
 */
export const exactNumericOfDouble = (x: Expr): Expr => {
	const exponent = exponentField(x)
	const implicit: Expr = {
		kind: "case",
		whens: [{ when: eq(exponent, integer(0)), result: lit.int(0, types.bigint) }],
		else: lit.int(2n ** 52n, types.bigint)
	}
	const significand = binary("+", fractionField(x), implicit)
	const power: Expr = binary("-", { kind: "greatest", args: [exponent, integer(1)] }, integer(1075))
	const digits = binary(
		"*",
		binary(
			"*",
			cast(binary("*", signOf(x), significand), types.numeric),
			exactPower(2, { kind: "greatest", args: [power, integer(0)] })
		),
		exactPower(5, { kind: "greatest", args: [binary("-", integer(0), power), integer(0)] })
	)
	const written = binary(
		"||",
		binary("||", cast(digits, types.text), lit.text("e", types.text)),
		cast({ kind: "least", args: [power, integer(0)] }, types.text)
	)
	const special = or([
		ge(x, lit.float(Number.POSITIVE_INFINITY, types.double)),
		le(x, lit.float(Number.NEGATIVE_INFINITY, types.double))
	])
	return {
		kind: "case",
		whens: [{ when: special, result: cast(x, types.numeric) }],
		else: cast(written, types.numeric)
	}
}

/** An index key of a column, ascending, under its column's collation and its type's default operator class. */
export const columnKey = (column: string): IndexKey => ({
	key: { kind: "column", column },
	collation: "default",
	opclass: "default",
	direction: "ASC"
})

/** An index key over an expression, which prints parenthesized: its type's default class and collation, ascending. */
export const exprKey = (expr: Expr): IndexKey => ({
	key: { kind: "expr", expr },
	collation: "default",
	opclass: "default",
	direction: "ASC"
})

/** An unaliased target. */
export const target = (expr: Expr): Target => ({ expr, name: { kind: "derived" } })

/** `expr AS alias`. */
export const targetAs = (expr: Expr, alias: string): Target => ({
	expr,
	name: { kind: "as", alias }
})

export const table = (schema: string, name: string, alias: string): FromSource => ({
	kind: "table",
	table: objectName(schema, name),
	alias
})

/** A CTE under its own name, its rows unproven: rows that may repeat (definedRefAs reads one as its definition states). */
export const cteRef = (name: string): FromSource => ({
	kind: "cte",
	name,
	alias: { kind: "own" },
	rows: "operand"
})

/** A CTE under a fresh alias, its rows unproven (cteRef). */
export const cteRefAs = (name: string, alias: string): FromSource => ({
	kind: "cte",
	name,
	alias: { kind: "as", alias },
	rows: "operand"
})

/**
 * A derived table that reads no item before it, (SELECT ...) AS "alias"(columns): its columns are `query`'s output
 * names (sql/ast.ts selectColumns; sql/naming.ts namedQuery), stated there alone.
 */
export const derived = (query: OperandSelect, alias: string): DerivedTable => ({
	kind: "derived",
	query,
	alias,
	lateral: false
})

/** A LATERAL derived table's query built inside it (`correlatedQuery`), and what it holds of the outer row. */
export interface BuiltLateral {
	readonly query: CorrelatedQuery<OperandSelect>
	readonly holds: LateralHolds
}

/**
 * The query `child` builds in the scope inside a correlated scope (`inside`, CorrelatedScope), the query of a LATERAL
 * derived table (`lateralDerived`), as a sub-link's is (`exists`): never a query built outside it. A lowering's is
 * LowerContext lateralQuery's, which records what it holds of the outer row (BuiltLateral `holds`).
 */
export const correlatedQuery = <S extends CorrelatedScope>(
	inside: S,
	child: (inside: S) => OperandSelect
): CorrelatedQuery<OperandSelect> => heldInside(child(inside))

/** `built` with its query rewritten by `rewrite`, in the scope that built it (`rewrittenInside`), holding what it held. */
export const rewrittenLateral = (
	built: BuiltLateral,
	rewrite: (query: OperandSelect) => OperandSelect
): BuiltLateral => ({ query: rewrittenInside(built.query, rewrite), holds: built.holds })

/**
 * A LATERAL derived table, LATERAL (SELECT ...) AS "alias"(columns), read again for each row before it or once a value
 * of what it reads (`lateral`, sql/ast.ts LateralReads), a correlated scope: its query is one built inside it
 * (`correlatedQuery`), its columns that query's output names, as `derived`'s.
 */
export const lateralDerived = (
	built: BuiltLateral,
	alias: string,
	lateral: LateralReads
): DerivedTable => ({ kind: "derived", query: built.query, alias, lateral, holds: built.holds })

/**
 * `source` with its query rewritten by `rewrite` (a widening of its targets, a binding's): a LATERAL one's built in the
 * scope its builder took, as its query was (`rewrittenInside`), so the rewrite stands in that scope too.
 */
export const rewrittenDerived = (
	source: DerivedTable,
	rewrite: (query: OperandSelect) => OperandSelect
): DerivedTable =>
	source.lateral === false
		? { ...source, query: rewrite(source.query) }
		: { ...source, query: rewrittenInside(source.query, rewrite) }

/** The unit relation's one row under `alias`: `(SELECT) AS alias`, one row of no column, which VALUES cannot spell. */
export const unitRow = (alias: string): FromSource =>
	derived(select(provedCore("oneRow", [], [], [])), alias)

/** `first JOIN source ON on`: a join chain of one step. */
export const join = (first: FromSource, source: FromSource, on: Expr): FromItem => ({
	kind: "joins",
	first,
	steps: [{ kind: "on", source, on }]
})

/**
 * A relation input's arrays under `alias` (sql/ast.ts ArraysSource): its columns' arrays, read in lockstep, or its count
 * of rows of no column (sql/print.ts).
 */
export const arrays = (source: ArraysSource, alias: string): FromSource => ({
	kind: "arrays",
	source,
	alias
})

/**
 * SELECT <targets> [FROM <from>] [WHERE <where>] whose rows may repeat: an operand (sql/ast.ts OperandCore), with no
 * DISTINCT, GROUP BY or HAVING; an empty FROM is none, and `where` is the WHERE's conjuncts, the empty list none.
 */
export const core = (
	targets: ReadonlyArray<Target>,
	from: ReadonlyArray<FromItem>,
	where: ReadonlyArray<Expr>
): OperandCore => ({
	kind: "core",
	distinct: false,
	rows: "operand",
	targets,
	from,
	where,
	among: [],
	groupBy: [],
	having: []
})

/**
 * SELECT <targets> [FROM <from>] [WHERE <where>] under the proof that no row repeats (sql/ast.ts RowsProof): a set
 * core without DISTINCT.
 */
export const provedCore = (
	rows: RowsProof,
	targets: ReadonlyArray<Target>,
	from: ReadonlyArray<FromItem>,
	where: ReadonlyArray<Expr>
): Extract<SetCore, { readonly distinct: false }> => ({
	kind: "core",
	distinct: false,
	rows,
	targets,
	from,
	where,
	among: [],
	groupBy: [],
	having: []
})

/** An operand core read as a set under its proof (sql/ast.ts RowsProof), every clause kept. */
export const proved = (rows: RowsProof, c: OperandCore): SetCore => ({ ...c, rows })

/** An operand core grouped by `groupBy`, each group one row: every GROUP BY expression is among its targets. */
export const grouped = (c: OperandCore, groupBy: ReadonlyArray<Expr>): SetCore => ({
	...c,
	rows: "grouped",
	groupBy
})

/**
 * Each expression's structural text (`exprText`), written once per expression: an AST is immutable, so the text is a
 * fact of the expression, where every conjunct of a level was written again at each of the binding's many reads of its
 * conditions (sql/bind.ts conjunctsOf).
 */
const exprTexts = new WeakMap<Expr, string>()

/**
 * A value's structural text: its JSON, every field of every object whatever its kind, each object's fields in the order
 * of their names and a bigint its digits and `n`, so two values of one structure are one text whichever order their
 * builders wrote each object's fields in, and two that differ in any field two. The AST holds no field apart from its
 * structure (no source location), so the text drops none.
 */
export const structuralText = (value: unknown): string =>
	JSON.stringify(value, (_, v: unknown) => {
		if (typeof v === "bigint") {
			return `${v}n`
		}
		if (typeof v !== "object" || v === null || Array.isArray(v)) {
			return v
		}
		return Object.fromEntries(Object.entries(v).toSorted(([a], [b]) => compareStrings(a, b)))
	})

/** An expression's structural text (`structuralText`): two expressions of one text are one expression. */
export const exprText = (e: Expr): string => exprTexts.getOrInsertComputed(e, structuralText)

/**
 * Each of `conjuncts` once, the first of each text (`exprText`), in order: AND holds one conjunct twice as once, but
 * for one that holds a sublink or a VOLATILE call (`opaque`), each evaluation of which may differ, kept every time.
 */
export const distinctConjuncts = (
	conjuncts: ReadonlyArray<Expr>,
	opaque: (e: Expr) => boolean
): ReadonlyArray<Expr> => {
	const seen = new Set<string>()
	return conjuncts.filter((c) => {
		if (opaque(c)) {
			return true
		}
		const text = exprText(c)
		if (seen.has(text)) {
			return false
		}
		seen.add(text)
		return true
	})
}

/** The membership `among` with each column's expression mapped by `f`, its keys and rows as they stand. */
export const amongColumnsMapped = (among: Among, f: (e: Expr) => Expr): Among => ({
	...among,
	columns: mapNonEmpty(among.columns, (c) => ({ ...c, expr: f(c.expr) }))
})

/** Each membership's rows as an array (`amongArray`), stated once per membership, as its query is (`amongQueries`). */
const amongArrays = new WeakMap<Among, Expr>()

/**
 * A membership's rows as the array of its one column's values, `ARRAY(<rows>)` (`amongRows`), one per membership, so
 * every reader of its value reads the same one.
 */
export const amongArray = (among: Among): Expr =>
	amongArrays.getOrInsertComputed(among, (a) => ({ kind: "array", query: amongRowsInside(a) }))

/**
 * A membership's rows (`amongRows`) as the query of the sub-link it is printed as: built inside it, as the membership
 * was (sql/ast.ts Among, `amongInside`).
 */
export const amongRowsInside = (among: Among): CorrelatedQuery<Select> =>
	heldInside(amongRows(among))

/**
 * A membership of one column (sql/ast.ts AmongOne) where `among` is one, its columns its one; none for one of several,
 * which only its level states (CoreFrame `among`).
 */
export const amongOne = (among: Among): AmongOne | undefined => {
	const [only, ...more] = among.columns
	return more.length === 0 ? { ...among, columns: [only] } : undefined
}

/** Each membership's rows as a query (`amongRows`), stated once per membership, which no pass alters. */
const amongQueries = new WeakMap<Among, Select>()

/**
 * A membership's rows as a query (sql/ast.ts Among): SELECT DISTINCT <each column's key, in order> FROM <its FROM>
 * [WHERE <its WHERE>], one target per column. One query per membership, so each reader of its rows, an `= ANY`'s
 * array (`amongCondition`), the binding's item of it (sql/bind.ts amongEntries), its identity (sql/identity.ts
 * amongIdentity), reads the same one.
 */
export const amongRows = (among: Among): Select =>
	amongQueries.getOrInsertComputed(among, (a) =>
		select(
			distinctCore(
				mapNonEmpty(a.columns, (c) => target(c.key)),
				a.from,
				a.where
			)
		)
	)

/**
 * The condition a membership states (sql/ast.ts Among), the one place its SQL is spelled, by its arity.
 *
 * - One column: `<column> = ANY (ARRAY(<rows>))`, its rows' query (`amongRows`). PostgreSQL's B-tree takes a scalar
 *   array as one index condition, so an index on the column seeks each of the array's values, the array read once.
 * - Several: PostgreSQL has no indexable row `= ANY`. An `= ANY` of each column alone admits every combination of
 *   their values, a cross product of what each admits: 90,000 rows where 300 pairs hold, where the joint test reads
 *   300. So it is `EXISTS (SELECT 1 FROM <its FROM> WHERE [<its WHERE> AND] <i-th key> = <i-th column> AND …)`, which
 *   PostgreSQL plans as a semi-join. Only a statement no advice holds (sql/emit.ts Emitting `costChosen`) prints this
 *   form.
 *
 * A bound statement holds no membership (sql/bind.ts Binder `core`). The binding states one of one column as its
 * condition (sql/ast.ts Expr `among`), a binding of the read's index where one serves it, which its renamer lowers to
 * this `= ANY`, as the printer does. It states one of several as its level's driving item,
 * `(<rows>) AS <alias>` equal to the row at each column, which its advice states, the index searched once per distinct
 * row of its rows.
 */
export const amongCondition = (among: Among): Expr => {
	const [only, ...more] = among.columns
	if (more.length === 0) {
		return { kind: "equalsAny", expr: only.expr, array: amongArray(among), schema: only.schema }
	}
	const matched = mapNonEmpty(among.columns, (c): Expr => ({
		kind: "binary",
		op: "=",
		left: c.key,
		right: c.expr,
		schema: c.schema
	}))
	return {
		kind: "exists",
		query: heldInside(
			operandSelect(
				core(
					[target(lit.int(1, types.integer))],
					among.from,
					isNonEmpty(among.where) ? [and(among.where), ...matched] : matched
				)
			)
		),
		not: false
	}
}

/**
 * The core with each target mapped by `f`, position by position, its projection kept: under DISTINCT still at least one
 * target.
 */
export const mapTargets = <C extends SelectCore>(c: C, f: (t: Target, i: number) => Target): C =>
	c.distinct === false
		? { ...c, targets: c.targets.map(f) }
		: { ...c, targets: mapNonEmpty(c.targets, f) }

/**
 * SELECT DISTINCT <targets> [FROM <from>] [WHERE <where>]: at least one target, as DISTINCT requires; no GROUP BY or
 * HAVING. It merges rows under PostgreSQL's equality, -0 and +0 one value, keeping the one its plan meets first, so a
 * node's set boundary, whose rows are facts, is a set of facts instead (ir/compare.ts factSet, the conservative
 * lowering's setOf and factSetCore). It stands where that merge loses nothing: a key set a statement probes or matches
 * under that equality, the rows a key reads the same at either zero; rows of no float, or whose floats are the
 * canonical zero the checker gave a merge (check/merge.ts); a stored relation's rows, which a key of PostgreSQL's
 * equality keeps apart; and a write's or a DDL statement's own sets, which state their own identity.
 */
export const distinctCore = (
	targets: NonEmptyReadonlyArray<Target>,
	from: ReadonlyArray<FromItem>,
	where: ReadonlyArray<Expr>
): SetCore => ({
	kind: "core",
	distinct: true,
	targets,
	from,
	where,
	among: [],
	groupBy: [],
	having: []
})

/** SELECT DISTINCT ON (<on>) <targets> [FROM <from>] [WHERE <where>]: at least one key and one target. */
export const distinctOnCore = (
	on: NonEmptyReadonlyArray<Expr>,
	targets: NonEmptyReadonlyArray<Target>,
	from: ReadonlyArray<FromItem>,
	where: ReadonlyArray<Expr>
): SetCore => ({
	kind: "core",
	distinct: { on },
	targets,
	from,
	where,
	among: [],
	groupBy: [],
	having: []
})

/**
 * The unit marker: the one target that reads a relation of no column where a target is required, under DISTINCT or as
 * a set operation's arm. Each row it reads is the one row of no column.
 */
export const unitTargets: NonEmptyReadonlyArray<Target> = [target(lit.bool(true))]

/**
 * A CTE of its name and its body, materialized as PostgreSQL chooses: its columns are its body's output names
 * (sql/ast.ts cteColumns; sql/naming.ts namedBody), stated there alone.
 */
export const cte = (name: string, query: CteBody): Cte => ({
	name,
	materialized: "planner",
	query
})

/** WITH <ctes>, not recursive. */
export const withOf = (ctes: NonEmptyReadonlyArray<Cte>): WithClause => ({
	kind: "ctes",
	recursive: false,
	ctes
})

/** A full query of its set body: no WITH, ORDER BY, LIMIT or OFFSET. */
export const select = (body: SelectBody): Select => ({
	kind: "select",
	with: { kind: "none" },
	body,
	orderBy: [],
	limit: { kind: "all" },
	offset: { kind: "none" },
	fence: "none"
})

/**
 * A full query of a body whose rows may repeat, an operand (sql/ast.ts OperandSelect): no WITH, ORDER BY, LIMIT or
 * OFFSET.
 */
export const operandSelect = (body: OperandBody): OperandSelect => ({
	kind: "select",
	with: { kind: "none" },
	body,
	orderBy: [],
	limit: { kind: "all" },
	offset: { kind: "none" },
	fence: "none"
})

/**
 * The set operation `like` over rebuilt `arms`, one per arm in order: a UNION ALL under its proof keeps it only over
 * set arms, so a rebuilt arm that is no set is a defect of the rebuild.
 */
export const withArms = (
	like: SetOperation,
	arms: readonly [SetOperand, SetOperand, ...Array<SetOperand>]
): SetOperation => {
	if (like.op !== "UNION ALL" || like.rows === "oneRow" || like.rows === "operand") {
		return { ...like, arms }
	}
	const set = (arm: SetOperand): SetArm => {
		if (arm.kind === "core") {
			if (isSetBody(arm)) {
				return arm
			}
		} else if (isSetQuery(arm)) {
			return arm
		}
		defect("a rebuilt UNION ALL arm that is a set, as the UNION ALL's proof requires")
	}
	const [first, second, ...rest] = arms
	return { ...like, arms: [set(first), set(second), ...rest.map(set)] }
}

/**
 * A query rebuilt from a set query, a set still, as every rebuild that keeps its rows keeps it (a rename, a cast of
 * targets); `what` names the rebuild, whose returning an operand is a defect of it.
 */
export const setQueryOf = (query: OperandSelect, what: string): Select => {
	if (isSetQuery(query)) {
		return query
	}
	defect(`${what}, which keeps a set query a set`)
}

/** A body rebuilt from a set body, a set still (setQueryOf). */
export const setBodyOf = (body: OperandBody, what: string): SelectBody => {
	if (isSetBody(body)) {
		return body
	}
	defect(`${what}, which keeps a set body a set`)
}

/** A body as a set operation's arm: a set operation nests parenthesized, as the body of a query of its own. */
export const asOperand = (body: OperandBody): SetOperand =>
	body.kind === "setOp" ? operandSelect(body) : body

/** A set body as a set arm: a set operation nests parenthesized, as the body of a query of its own. */
export const asSetArm = (body: SelectBody): SetArm => (body.kind === "setOp" ? select(body) : body)

/**
 * `body` then `arm`, combined by the set-making `op` left to right: a set operation of `op` continues with one more
 * arm, and any other body becomes the first arm. A set-making operator absorbs its arms' repeats, so its arms are
 * operands.
 */
export const continued = (
	op: "UNION" | "INTERSECT" | "EXCEPT",
	body: OperandBody,
	arm: SetOperand
): SetOperation => {
	if (body.kind === "setOp" && body.op === op) {
		const [first, second, ...rest] = body.arms
		return { kind: "setOp", op, arms: [first, second, ...rest.concat([arm])] }
	}
	return { kind: "setOp", op, arms: [asOperand(body), arm] }
}

/**
 * Whether a FROM source's rows are a set, no two of them equal, by what the source states of them: a stored relation's
 * rows read whole, a statement trigger's transition rows, a share part's rows (memberRows, or an evaluation's Select),
 * a context's one fact or none, and rows as arrays, a relation input's facts, a carried copy made a set
 * (lower/shapes/share/keyed.ts #arrays) or a carrier's fill (sql/carriers.ts), are; a probe's are where it reaches at
 * most one row (ProbeBy `key`, `arbiter`, `last`), and a group's or a bound range's delivered columns may repeat; a
 * derived table's where its query is one (isSetQuery); a CTE's and a function's as their builders state them
 * (SourceRows); and a VALUES list's where it is one row.
 */
export const readsSet = (source: FromSource): boolean => {
	switch (source.kind) {
		case "table":
		case "read":
		case "view":
		case "transition":
		case "enclosing":
		case "context":
		case "arrays":
			return true
		case "probe":
			switch (source.by.kind) {
				case "key":
				case "arbiter":
				case "last":
					return true
				case "rows":
				case "group":
					return false
			}
		case "derived":
			return isSetQuery(source.query)
		case "cte":
		case "function":
			return source.rows === "set"
		case "values":
			return source.rows.length === 1
	}
}

/** Whether every source of FROM items reads a set, a join chain's each. */
const fromReadsSets = (from: ReadonlyArray<FromItem>): boolean =>
	from.every((item) =>
		item.kind === "joins"
			? readsSet(item.first) && item.steps.every((step) => readsSet(step.source))
			: readsSet(item)
	)

/**
 * A core reading every row of `from` through `targets`, which hold a key of them: a set, keyed, when every source it
 * reads is a set, and otherwise an operand, whose rows repeat as its sources' do.
 */
export const keyedRead = (
	targets: ReadonlyArray<Target>,
	from: ReadonlyArray<FromItem>,
	where: ReadonlyArray<Expr>
): SelectCore =>
	fromReadsSets(from) ? provedCore("keyed", targets, from, where) : core(targets, from, where)

/**
 * A keyed read (keyedRead) that stands where a set is required, `what`: a source of it that may repeat rows is a defect
 * of the lowering that put it there.
 */
export const keyedSet = (
	targets: ReadonlyArray<Target>,
	from: ReadonlyArray<FromItem>,
	where: ReadonlyArray<Expr>,
	what: string
): SetCore => {
	if (!fromReadsSets(from)) {
		defect(`${what}, which reads sets`)
	}
	return provedCore("keyed", targets, from, where)
}

/** A CTE a statement defines once and reads by name: its columns, and its rows, a set where its query's are (definedCte). */
export interface DefinedCte {
	readonly name: string
	readonly columns: ReadonlyArray<string>
	readonly rows: SourceRows
}

/** The CTE `name` of `columns` defined as `query`: its rows a set where the query's are (sql/ast.ts isSetQuery). */
export const definedCte = (
	name: string,
	columns: ReadonlyArray<string>,
	query: OperandSelect
): DefinedCte => ({ name, columns, rows: isSetQuery(query) ? "set" : "operand" })

/** The CTE `defined` under a fresh alias, its rows as its definition states them. */
export const definedRefAs = (defined: DefinedCte, alias: string): FromSource => ({
	kind: "cte",
	name: defined.name,
	alias: { kind: "as", alias },
	rows: defined.rows
})

/**
 * Every column of the CTE `defined`, read under `alias`: a set, keyed by its whole heading, when the CTE's rows are one,
 * and an operand when they may repeat.
 */
export const cteRead = (alias: string, defined: DefinedCte): OperandSelect => {
	const targets = defined.columns.map((c) => target(col(alias, c)))
	const from = [definedRefAs(defined, alias)]
	switch (defined.rows) {
		case "set":
			return select(provedCore("keyed", targets, from, []))
		case "operand":
			return operandSelect(core(targets, from, []))
	}
}

/** Two or more arms combined by the set-making `op`, left to right: a set whatever its arms repeat. */
export const setOperation = (
	op: "UNION" | "INTERSECT" | "EXCEPT",
	arms: readonly [SetOperand, SetOperand, ...Array<SetOperand>]
): SelectBody => ({ kind: "setOp", op, arms })

/** The arms combined by the set-making `op`, left to right: the one arm itself, or one set operation of them all. */
export const setOp = (
	op: "UNION" | "INTERSECT" | "EXCEPT",
	arms: NonEmptyReadonlyArray<SetOperand>
): OperandBody => {
	const [first, second, ...rest] = arms
	return second === undefined ? first : { kind: "setOp", op, arms: [first, second, ...rest] }
}

/**
 * `body` then the set `arm`, combined by UNION ALL under the proof `rows` left to right: a UNION ALL under the same proof
 * continues with one more arm, and any other set body becomes the first arm.
 */
export const continuedAll = (
	rows: "disjoint" | "certified",
	body: SelectBody,
	arm: SetArm
): SelectBody => {
	if (body.kind === "setOp" && body.op === "UNION ALL") {
		if (body.rows === "disjoint" || body.rows === "certified") {
			if (body.rows === rows) {
				const [first, second, ...rest] = body.arms
				return {
					kind: "setOp",
					op: "UNION ALL",
					rows,
					arms: [first, second, ...rest.concat([arm])]
				}
			}
		}
	}
	return { kind: "setOp", op: "UNION ALL", rows, arms: [asSetArm(body), arm] }
}

/** The set arms combined by UNION ALL under the proof that no two share a row, left to right, or the one arm itself. */
export const unionAll = (
	rows: "disjoint" | "certified",
	arms: NonEmptyReadonlyArray<SetArm>
): SelectBody => {
	const [first, second, ...rest] = arms
	return second === undefined
		? first
		: { kind: "setOp", op: "UNION ALL", rows, arms: [first, second, ...rest] }
}

/** Arms combined by UNION ALL whose rows may repeat, an operand, left to right, or the one arm itself. */
export const operandUnionAll = (arms: NonEmptyReadonlyArray<SetOperand>): OperandBody => {
	const [first, second, ...rest] = arms
	return second === undefined
		? first
		: { kind: "setOp", op: "UNION ALL", rows: "operand", arms: [first, second, ...rest] }
}

/** SELECT <targets> [FROM <from>] [WHERE <where>] as a full query whose rows may repeat: an operand. */
export const simpleSelect = (
	targets: ReadonlyArray<Target>,
	from: ReadonlyArray<FromItem>,
	where: ReadonlyArray<Expr>
): OperandSelect => operandSelect(core(targets, from, where))

/** SELECT <targets> [FROM <from>] [WHERE <where>] as a full query, under the proof that no row repeats. */
export const provedSelect = (
	rows: RowsProof,
	targets: ReadonlyArray<Target>,
	from: ReadonlyArray<FromItem>,
	where: ReadonlyArray<Expr>
): Select => select(provedCore(rows, targets, from, where))

/**
 * SELECT <fn>(): the call of the function `fn` of no argument as a statement of its own, its one row its result, as a
 * data step's bracket calls a level's re-check (physical/ddl/immutable.ts dataStepBracket).
 */
export const calledAlone = (fn: ObjectName): Select =>
	provedSelect(
		"oneRow",
		[
			{
				expr: qualifiedCall(
					{ kind: "qualified", schema: fn.schema, name: fn.name, volatility: "VOLATILE" },
					[]
				),
				name: { kind: "derived" }
			}
		],
		[],
		[]
	)

/**
 * PERFORM 1 FROM (<query>) AS "found"; IF FOUND THEN <body> END IF: `body` run when `query` returns a row, the query
 * planned for all its rows (sql/ast.ts PlStatement whenFound), as a probe whose row refuses is, whose rows are none
 * wherever what it refuses holds. Any query stands under it, its WITH and its set operations included.
 */
export const whenFound = (
	query: OperandSelect,
	body: NonEmptyReadonlyArray<PlStatement>
): PlStatement => ({ kind: "whenFound", query, alias: "found", body })

/**
 * IF EXISTS (<query>) THEN <body> END IF, its query built inside its EXISTS (`exists`): `body` run where `query` holds a row, the query read to its first row and no
 * further, an EXISTS sublink being planned and run as a LIMIT 1 is (PostgreSQL 19, src/backend/optimizer/plan/subselect.c
 * make_subplan at 215-216), so a test whose answer is whether a row stands reads one row of each relation it seeks at
 * each of its keys, never every row that matches there: a probe's guard (physical/ddl/rules.ts probedBlocks,
 * analysis/theory/query.ts probeGuard), whose rows are a learner's beside the content they read, all of a package's
 * learners', where `whenFound`, which PostgreSQL plans and runs for every row, read every one of them (qti-pie's
 * takeSitting under LEDGER-VALUECELL: member_place read by its package, about 11.6k pages warm at 1x and 15.6k at 10x).
 */
export const whenExists = <S extends CorrelatedScope>(
	inside: S,
	query: (inside: S) => OperandSelect,
	body: NonEmptyReadonlyArray<PlStatement>
): PlStatement => ({ kind: "if", branches: [{ condition: exists(inside, query), body }], else: [] })
