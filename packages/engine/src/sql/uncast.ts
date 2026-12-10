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
import { nameKey, selectColumns, ctesOfWith } from "#compiler/sql/ast.ts"
import type { BindTable, ColumnPgTypes, ReadCatalog } from "#compiler/sql/bind.ts"
import { sameTypeRef, typeAsWritten, types } from "#compiler/sql/build.ts"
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
	return "precision" in t && !t.array ? types.numeric : undefined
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
 * the header): a cast to its own type, its base, its base's unbounded form, an integer widening of its base, or a
 * domain whose CHECK every value of the column's own type meets (ReadCatalog domainContains: the domain is the column's
 * own or an ancestor along its chain, or a text refinement's holding the column's language within its bound); or, in an
 * equality whose other side is typed `to` (`compared`), any domain over the column's base (ReadCatalog namedBase),
 * never a cast to another type, which converts the value: a value the domain refuses equals no value of it, so the
 * error the cast raises stands only at a row the equality reads no match at.
 */
const keepsValue = (
	column: ColumnPgTypes,
	to: TypeRef,
	catalog: ReadCatalog,
	compared: ReadonlyArray<TypeRef> | undefined
): boolean => {
	const free = unbounded(column.base)
	const held = to.kind === "named" && !to.array ? catalog.namedBase(to) : undefined
	return (
		sameTypeRef(to, column.own) ||
		sameTypeRef(to, column.base) ||
		(free !== undefined && sameTypeRef(to, free)) ||
		widens(column.base, to) ||
		catalog.domainContains(to, column.own) ||
		(held !== undefined &&
			sameTypeRef(held, column.base) &&
			compared !== undefined &&
			compared.length > 0 &&
			compared.every((t) => sameTypeRef(t, to)))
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

/** A column reference (Expr `column`). */
type ColumnExpr = Extract<Expr, { readonly kind: "column" }>

/**
 * The PostgreSQL types of `table`'s column `column`, every stored column's own (sql/bind.ts BindColumn `types`); none
 * for a name no column of the table bears, a computed key's (BindTable `computed`) among them.
 */
export const columnTypes = (table: BindTable, column: string): ColumnPgTypes | undefined =>
	table.columns.get(column)?.types

/**
 * The types of a statement's columns as its writing states them (`uncastComparisons`), each reference read by the
 * alias it names, an alias two FROM sources write read as neither's.
 */
export interface ColumnTyping {
	/**
	 * The PostgreSQL types of the column a reference reads (ColumnPgTypes): a stored table's column's, and a derived
	 * table's or a CTE's output's, the one types every expression that delivers it has, each a column; none for any
	 * other, and none for a recursive CTE's output its recursion delivers.
	 */
	readonly types: (e: ColumnExpr) => ColumnPgTypes | undefined
	/**
	 * The type an expression is typed at as written (sql/build.ts typeAsWritten): a placeholder's, a literal's, a cast's,
	 * a stored column's own, and a derived table's or a CTE's column's, the one type every expression that delivers it is
	 * typed at, as PostgreSQL resolves a set operation's column to a domain only where every arm delivers that domain;
	 * none for a recursive CTE's output its recursion delivers.
	 */
	readonly typedAt: (e: Expr) => TypeRef | undefined
}

/**
 * A statement's comparisons compared bare (`uncastComparisons`): the hooks that rewrite them, and its columns' types.
 */
export interface Uncast {
	readonly hooks: AstHooks
	readonly typing: ColumnTyping
}

/** Whether two columns' types are one: the same own type and base, and so the same equality. */
const sameTypes = (a: ColumnPgTypes, b: ColumnPgTypes): boolean =>
	sameTypeRef(a.own, b.own) && sameTypeRef(a.base, b.base) && a.identity === b.identity

/**
 * The hooks that compare each stored column bare (see the header), every column of the statement read by `typesOf`,
 * its types where the reference is to a stored table's column, and every expression typed by `typedAt`.
 */
const uncastHooks = (
	catalog: ReadCatalog,
	typesOf: (e: ColumnExpr) => ColumnPgTypes | undefined,
	typedAt: (e: Expr) => TypeRef | undefined
): AstHooks => {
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
		/** A membership's columns (sql/ast.ts Among), each compared bare as an `= ANY`'s is, a condition's (Expr `among`) too. */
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
			if (e.kind === "among") {
				const [column] = e.among.columns
				const expr = side(column.expr, undefined)
				return expr === column.expr
					? e
					: { ...e, among: { ...e.among, columns: [{ ...column, expr }] } }
			}
			if (e.kind !== "binary" || e.schema !== undefined || !comparisons.has(e.op)) {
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
 * The comparisons of a statement compared bare (see the header): `walk` walks the statement once to read each alias's
 * stored table from its FROM sources, a table's or a whole view's, and each derived table's and CTE's outputs, an alias
 * a statement names two relations by read as neither, and returns the hooks the statement is then rewritten by, beside
 * the types of its columns (ColumnTyping).
 */
export const uncastComparisons = (
	catalog: ReadCatalog,
	walk: (hooks: AstHooks) => unknown
): Uncast => {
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
			return (column) => columnTypes(table, column)
		}
		const view = catalog.view(key)
		if (view?.kind !== "whole") {
			return undefined
		}
		return (column) => {
			const installed = view.columns.get(column)
			return installed === undefined ? undefined : columnTypes(view.table, installed)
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
			if (source.kind === "cte" && source.alias.kind === "as") {
				references.set(source.alias.alias, source.name)
			}
			return source
		},
		select: (query) => {
			for (const cte of ctesOfWith(query.with)) {
				if (cte.query.kind === "select") {
					record(cte.name, cte.query)
				}
			}
			return query
		}
	})
	/** A stored table's column's types, of an alias no derived table or CTE reference writes too. */
	const typesOf = (e: ColumnExpr): ColumnPgTypes | undefined =>
		e.table === undefined || outputs.has(e.table) || references.has(e.table)
			? undefined
			: read.get(e.table)?.(e.column)
	/**
	 * The one reading `of` reads of every expression that delivers the derived table's or CTE's output `e` reads, each
	 * read `within` the outputs being read, none where two differ (`same`) or one reads none, or where the output is one
	 * of those it is read within: a recursive CTE's, its recursion delivering it, read as no output.
	 */
	const delivered = <T>(
		e: ColumnExpr,
		within: ReadonlySet<ReadonlyArray<Expr>>,
		of: (d: Expr, within: ReadonlySet<ReadonlyArray<Expr>>) => T | undefined,
		same: (a: T, b: T) => boolean
	): T | undefined => {
		const by =
			e.table === undefined || read.has(e.table)
				? undefined
				: outputs.get(references.get(e.table) ?? e.table)?.get(e.column)
		if (by === undefined || within.has(by)) {
			return undefined
		}
		const inner = new Set([...within, by])
		const [first, ...rest] = by.map((d) => of(d, inner))
		return first !== undefined && rest.every((t) => t !== undefined && same(t, first))
			? first
			: undefined
	}
	const typesWithin = (
		e: ColumnExpr,
		within: ReadonlySet<ReadonlyArray<Expr>>
	): ColumnPgTypes | undefined =>
		typesOf(e) ??
		delivered(
			e,
			within,
			(d, inner) => (d.kind === "column" ? typesWithin(d, inner) : undefined),
			sameTypes
		)
	const typedWithin = (e: Expr, within: ReadonlySet<ReadonlyArray<Expr>>): TypeRef | undefined =>
		typeAsWritten(
			e,
			(column) => typesOf(column)?.own ?? delivered(column, within, typedWithin, sameTypeRef)
		)
	const typedAt = (e: Expr): TypeRef | undefined => typedWithin(e, new Set())
	return {
		hooks: uncastHooks(catalog, typesOf, typedAt),
		typing: { types: (e) => typesWithin(e, new Set()), typedAt }
	}
}
