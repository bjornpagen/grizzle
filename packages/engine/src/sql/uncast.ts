/**
 * Uncast: every comparison of a stored column compares the column bare.
 *
 * A lowering writes a stored column under casts where it reads the column at another type than its own: a derived
 * relation's closing cast to its heading's type (physical/derived/definition.ts withColumnTypes), a union arm's relabel
 * to its base where another arm delivers the column at another type (union/arms.ts armsColumns), a domain cast (ir/expr.ts `domainCast`), a widening; a flatten (sql/pull-up.ts) then
 * carries such a projection into the comparisons its reader states of it. PostgreSQL reads a comparison of a cast it
 * converts by (a CoerceToDomain, an int48 conversion, a numeric's typmod coercion) as a comparison of a computed value:
 * no index of the column serves it and no statistic of the column estimates it (PostgreSQL 19.0's EXPLAIN: `c::d2 = $1`
 * over d1's c, and `(c::text)::d1 = $1`, read c whole). So each side of a comparison that is a stored column under casts
 * that keep its value is the column itself, and the comparison is made where PostgreSQL resolves it from the column's own
 * type, its operator the one it resolved through the casts:
 *
 * - a cast to the type the value already has, to the column's base type or to that base's unbounded form (`numeric` of
 *   a `numeric(p, s)`, a vector of any dimension of a `vector(n)`): the value as it is;
 * - a cast to a domain whose CHECK every value of the column's own type meets, the column's own domain or an ancestor
 *   along its chain (ir/scalar.ts subsumes), or the text refinement's whose language within its bound holds the
 *   column's (check/refinement/index.ts guarantees), as a union's column type is the arm's whose refinement holds the
 *   other's (check/refinement/index.ts combine): the value as it is, and no error, since no value the column holds
 *   fails it;
 * - in an equality whose other side is typed at the domain (a placeholder, a literal, a cast, a stored column of it), a
 *   cast to any domain over the column's base: a value the domain refuses equals no value of it, so the cast's error
 *   stands only at a row the equality matches nothing at, and the bare equality reads that row as no match, as it
 *   reads every other row it matches nothing at. Never in another comparison, which such a row can satisfy;
 * - a widening of an integer (int2 to int4 or int8, int4 to int8): its value exactly, which PostgreSQL's cross-type
 *   integer operators compare with the other side (btree integer_ops: int48eq, int84lt, ...), an index of the column
 *   serving them.
 *
 * PostgreSQL resolves a comparison's operator from its operands' base types (parse_oper.c, a domain read as its base),
 * so the comparison of the bare column is by the operator of the cast one, of the same values. A text column's domain
 * compares under its own collation, pg_c_utf8, where its base's cast compared under the database's default, C.UTF-8
 * (hard-assumed): one equality and one order, and the one its B-tree holds. A COLLATE over the column stays over it.
 *
 * Applied to a statement after its logical rewrites, before its binding (sql/bind.ts), so the binding binds, and the
 * printer prints, the bare column.
 */
import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { BinaryOperator, Expr, FromSource, OperandBody } from "#compiler/sql/ast.ts"
import { nameKey, selectColumns } from "#compiler/sql/ast.ts"
import type { ColumnPgTypes, ReadCatalog } from "#compiler/sql/bind.ts"
import { sameTypeRef, types } from "#compiler/sql/build.ts"
import { type AstHooks, identityHooks } from "#compiler/sql/transform.ts"

/** The comparisons a B-tree serves, each of two scalars of one type family. */
const comparisons: ReadonlySet<BinaryOperator> = new Set<BinaryOperator>([
	"=",
	"<>",
	"<",
	"<=",
	">",
	">="
])

/** The width of each integer type, by which a cast of one to another widens. */
const integerWidth: Partial<Readonly<Record<string, number>>> = {
	smallint: 2,
	integer: 4,
	bigint: 8
}

/** A type's unbounded form, the type its typmod bounds: `numeric` of `numeric(p, s)`, a named type's of no typmod. */
const unbounded = (t: TypeRef): TypeRef | undefined => {
	if (t.kind === "named") {
		return t.typmod.length === 0 ? undefined : { ...t, typmod: [] }
	}
	return t.name === "numeric" && !t.array && t.precision !== undefined ? types.numeric : undefined
}

/** Whether a cast of a value of base type `from` to `to`, an integer type, widens it. */
const widens = (from: TypeRef, to: TypeRef): boolean => {
	if (from.kind !== "builtin" || to.kind !== "builtin" || from.array || to.array) {
		return false
	}
	const f = integerWidth[from.name]
	const t = integerWidth[to.name]
	return f !== undefined && t !== undefined && t > f
}

/**
 * Whether a cast to `to` of a column of types `column` keeps its value and raises nothing for any value it holds (see
 * the header): a cast to its own type, its base, its base's unbounded form, an integer widening of its base, or a domain
 * whose CHECK every value of the column's own type meets (ReadCatalog domainContains: the domain is the column's own or
 * an ancestor along its chain, or a text refinement's holding the column's language within its bound); or, in an
 * equality whose other side is typed `to` (`compared`), any domain over the column's base: a value the domain refuses
 * equals no value of it, so the error the cast raises stands only at a row the equality reads no match at.
 */
const keepsValue = (
	column: ColumnPgTypes,
	to: TypeRef,
	catalog: ReadCatalog,
	compared: ReadonlyArray<TypeRef> | undefined
): boolean => {
	const free = unbounded(column.base)
	return (
		sameTypeRef(to, column.own) ||
		sameTypeRef(to, column.base) ||
		(free !== undefined && sameTypeRef(to, free)) ||
		widens(column.base, to) ||
		catalog.domainContains(to, column.own) ||
		(compared !== undefined && compared.length > 0 && compared.every((t) => sameTypeRef(t, to)))
	)
}

/**
 * The expressions each output of a query body delivers, by place: a core's target, a nested query's, and every arm's of a
 * set operation at that place.
 */
const outputsOf = (body: OperandBody): ReadonlyArray<ReadonlyArray<Expr>> => {
	switch (body.kind) {
		case "core":
			return body.targets.map((t) => [t.expr])
		case "select":
			return outputsOf(body.body)
		case "setOp": {
			const arms: ReadonlyArray<ReadonlyArray<ReadonlyArray<Expr>>> = body.arms.map(outputsOf)
			const [first] = arms
			return (first ?? []).map((_, at) => arms.flatMap((arm) => arm[at] ?? []))
		}
	}
}

/**
 * The hooks that compare each stored column bare (see the header), every column of the statement read by `typesOf`,
 * its types where the reference is to a stored table's column.
 */
const uncastHooks = (
	catalog: ReadCatalog,
	typesOf: (e: Extract<Expr, { readonly kind: "column" }>) => ColumnPgTypes | undefined,
	delivered: (e: Extract<Expr, { readonly kind: "column" }>) => ReadonlyArray<Expr> | undefined
): AstHooks => {
	/**
	 * The type an expression is typed at as written: a placeholder's, a literal's, a cast's, a stored column's own, and a
	 * derived table's or a CTE's column's, the one type every expression that delivers it is typed at (`delivered`), as
	 * PostgreSQL resolves a set operation's column to a domain only where every arm delivers that domain.
	 */
	const typedAt = (e: Expr): TypeRef | undefined => {
		switch (e.kind) {
			case "param":
			case "literal":
			case "cast":
				return e.type
			case "collate":
				return typedAt(e.expr)
			case "column": {
				const own = typesOf(e)?.own
				if (own !== undefined) {
					return own
				}
				const [first, ...rest] = (delivered(e) ?? []).map(typedAt)
				return first !== undefined && rest.every((t) => t !== undefined && sameTypeRef(t, first))
					? first
					: undefined
			}
			case "excluded":
			case "returning":
			case "clock":
			case "access":
			case "binary":
			case "negate":
			case "and":
			case "or":
			case "not":
			case "isTrue":
			case "between":
			case "inList":
			case "equalsAny":
			case "exists":
			case "subquery":
			case "array":
			case "row":
			case "case":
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
	/**
	 * The stored column `e` is, under casts that keep its value, in an equality whose other sides are typed `compared`
	 * (none in any other comparison); none where it is no such column.
	 */
	const columnUnder = (
		e: Expr,
		compared: ReadonlyArray<TypeRef> | undefined
	): { readonly column: Expr; readonly types: ColumnPgTypes } | undefined => {
		if (e.kind === "column") {
			const t = typesOf(e)
			return t === undefined ? undefined : { column: e, types: t }
		}
		if (e.kind !== "cast") {
			return undefined
		}
		const inner = columnUnder(e.expr, compared)
		return inner !== undefined && keepsValue(inner.types, e.type, catalog, compared)
			? inner
			: undefined
	}
	/** A side of a comparison, the stored column it is under casts that keep its value, bare. */
	const side = (e: Expr, others: ReadonlyArray<Expr> | undefined): Expr => {
		if (e.kind === "collate") {
			const expr = side(e.expr, others)
			return expr === e.expr ? e : { ...e, expr }
		}
		if (e.kind !== "cast") {
			return e
		}
		const typed = others?.map(typedAt)
		const compared = typed?.every((t) => t !== undefined) === true ? typed : undefined
		return columnUnder(e, compared)?.column ?? e
	}
	return {
		...identityHooks,
		/** A membership's columns (sql/ast.ts Among), each compared bare as an `= ANY`'s is. */
		core: (c) => {
			const among = c.among.map((a) => {
				const columns = mapNonEmpty(a.columns, (column) => {
					const expr = side(column.expr, undefined)
					return expr === column.expr ? column : { ...column, expr }
				})
				return columns.every((column, i) => column === a.columns[i]) ? a : { ...a, columns }
			})
			return among.every((a, i) => a === c.among[i]) ? c : { ...c, among }
		},
		expr: (e) => {
			if (e.kind === "inList") {
				const expr = side(e.expr, e.not ? undefined : e.list)
				return expr === e.expr ? e : { ...e, expr }
			}
			if (e.kind === "equalsAny") {
				const expr = side(e.expr, undefined)
				return expr === e.expr ? e : { ...e, expr }
			}
			if (
				e.kind !== "binary" ||
				e.schema !== undefined ||
				!comparisons.has(e.op) ||
				e.left.kind === "row" ||
				e.right.kind === "row"
			) {
				return e
			}
			const equality = e.op === "="
			const left = side(e.left, equality ? [e.right] : undefined)
			const right = side(e.right, equality ? [e.left] : undefined)
			return left === e.left && right === e.right ? e : { ...e, left, right }
		}
	}
}

/**
 * The hooks that compare each stored column of a statement bare (see the header): `walk` walks the statement once to
 * read each alias's stored table from its FROM sources, a table's or a whole view's, an alias a statement names two
 * relations by read as neither, and returns the hooks the statement is then rewritten by.
 */
export const uncastComparisons = (
	catalog: ReadCatalog,
	walk: (hooks: AstHooks) => unknown
): AstHooks => {
	const read = new Map<string, ((column: string) => ColumnPgTypes | undefined) | undefined>()
	/** Each derived table's and each CTE's outputs, by its alias or name, each the expressions that deliver it. */
	const outputs = new Map<string, ReadonlyMap<string, ReadonlyArray<Expr>> | undefined>()
	/** Each CTE reference's CTE, by the reference's alias. */
	const references = new Map<string, string>()
	const record = (name: string, query: Extract<OperandBody, { readonly kind: "select" }>): void => {
		const names = selectColumns(query)
		const delivered = outputsOf(query.body)
		outputs.set(
			name,
			outputs.has(name)
				? undefined
				: new Map(names.map((column, at) => [column, delivered[at] ?? []] as const))
		)
	}
	const columnsOf = (
		source: FromSource
	): ((column: string) => ColumnPgTypes | undefined) | undefined => {
		if (source.kind !== "table" && source.kind !== "read") {
			return undefined
		}
		const key = nameKey(source.table)
		const table = catalog.table(key)
		if (table !== undefined) {
			return (column) => table.types.get(column)
		}
		const view = catalog.view(key)
		if (view?.kind !== "whole") {
			return undefined
		}
		return (column) => {
			const installed = view.columns.get(column)
			return installed === undefined ? undefined : view.table.types.get(installed)
		}
	}
	walk({
		...identityHooks,
		fromSource: (source) => {
			if (source.kind === "table" || source.kind === "read") {
				read.set(source.alias, read.has(source.alias) ? undefined : columnsOf(source))
			}
			if (source.kind === "derived") {
				record(source.alias, source.query)
			}
			if (source.kind === "cte" && source.alias !== undefined) {
				references.set(source.alias, source.name)
			}
			return source
		},
		select: (query) => {
			for (const cte of query.with?.ctes ?? []) {
				if (cte.query.kind === "select") {
					record(cte.name, cte.query)
				}
			}
			return query
		}
	})
	return uncastHooks(
		catalog,
		(e) => (e.table === undefined ? undefined : read.get(e.table)?.(e.column)),
		(e) =>
			e.table === undefined
				? undefined
				: outputs.get(references.get(e.table) ?? e.table)?.get(e.column)
	)
}
