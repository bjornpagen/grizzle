import type { TypeRef } from "#compiler/core/literal.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import { type Narrowing, unnarrowed } from "#compiler/ir/narrowing.ts"
import { type ColumnNames, fieldColumnType, type PhysicalNames } from "#compiler/ir/physical.ts"
import type { NodeOf, RelDag } from "#compiler/ir/rel.ts"
import {
	type Cte,
	type Expr,
	type FromSource,
	nameKey,
	type OperandBody,
	type OperandSelect,
	type Select,
	selectColumns,
	sourceQualifier,
	storedColumnKey,
	type StoredColumnKey
} from "#compiler/sql/ast.ts"
import { core, operandSelect, sameTypeRef, unitTargets } from "#compiler/sql/build.ts"
import { inertVisitor, visitSelect } from "#compiler/sql/transform.ts"

/**
 * The PostgreSQL type of every installed column the nodes of `dag` read, each source through `narrowing`: each column
 * of an ordinary relation's table, and of a lower derived relation's stored table, at its field's column type
 * (ir/physical.ts fieldColumnType). A table column is created at that type, and a stored table's column is closed to it
 * by its own definition (physical/derived/definition.ts withColumnTypes).
 */
export const installedColumns = (
	dag: RelDag,
	narrowing: Narrowing,
	names: ColumnNames,
	tableOf: (node: NodeOf<"Base">) => { readonly schema: string; readonly name: string }
): ReadonlyMap<StoredColumnKey, TypeRef> => {
	const out = new Map<StoredColumnKey, TypeRef>()
	for (const node of topoOrder(dag)) {
		if (node.kind !== "Base" || node.relationKind === "world") {
			continue
		}
		const table = tableOf(node)
		for (const c of narrowing.heading(node)) {
			out.set(
				storedColumnKey(nameKey(table), names.column(node.relation, c.name)),
				fieldColumnType(names, c.type).type
			)
		}
	}
	return out
}

/**
 * The PostgreSQL type a lowered query delivers at each output position, or an expression over its FROM items, where
 * the statement fixes it, so a column already at its type needs no cast to it.
 *
 * The type follows PostgreSQL's own resolution, back through derived tables, CTEs, VALUES lists and set operation
 * arms: a typed literal, a typed placeholder or a cast is its type; a COLLATE keeps its operand's; an installed
 * column is its column type, and a context source's column the type its claim is cast to; a set operation's column, or
 * a VALUES column, is its arms' type when every arm has the same one, which is the only way PostgreSQL resolves a set
 * operation to a domain (a domain among differing types is read as its base). Anything else, an operator, a function,
 * an aggregate, a CASE, a recursive CTE's feedback reference, is not followed: its type is unknown, undefined, and a
 * column of unknown type is cast.
 *
 * Generated names are single-assignment (sql/naming.ts NameSupply): a relation alias or CTE name is defined once per
 * statement, so a column reference resolves by its alias alone.
 */
class Delivered {
	readonly #installed: ReadonlyMap<StoredColumnKey, TypeRef>
	readonly #items = new Map<string, FromSource>()
	readonly #ctes = new Map<string, Cte>()

	constructor(query: OperandSelect, installed: ReadonlyMap<StoredColumnKey, TypeRef>) {
		this.#installed = installed
		visitSelect(query, {
			...inertVisitor,
			fromItem: (item) => {
				switch (item.kind) {
					case "table":
					case "read":
					case "view":
					case "probe":
					case "enclosing":
					case "transition":
					case "derived":
					case "values":
					case "function":
					case "arrays":
					case "context":
						this.#items.set(item.alias, item)
						return
					case "cte":
						this.#items.set(sourceQualifier(item), item)
						return
					case "joins":
						return
				}
			},
			with: (w) => {
				for (const c of w.ctes) {
					this.#ctes.set(c.name, c)
				}
			}
		})
	}

	/** `active` names the CTE columns whose definitions are being followed around this one. */
	body(body: OperandBody, p: number, active: ReadonlySet<string>): TypeRef | undefined {
		switch (body.kind) {
			case "core": {
				const t = body.targets[p]
				return t === undefined ? undefined : this.expr(t.expr, active)
			}
			case "select":
				return this.body(body.body, p, active)
			case "setOp":
				return this.#common(body.arms.map((arm) => this.body(arm, p, active)))
		}
	}

	/** The one type every member has, or undefined when some member's is unknown or two differ. */
	#common(members: ReadonlyArray<TypeRef | undefined>): TypeRef | undefined {
		const [first, ...rest] = members
		return first !== undefined && rest.every((t) => t !== undefined && sameTypeRef(t, first))
			? first
			: undefined
	}

	expr(e: Expr, active: ReadonlySet<string>): TypeRef | undefined {
		switch (e.kind) {
			case "literal":
			case "param":
			case "clock":
			case "cast":
			case "composite":
				return e.type
			case "collate":
			case "access":
				return this.expr(e.expr, active)
			case "column":
				return e.table === undefined ? undefined : this.#column(e.table, e.column, active)
			case "subquery":
				return this.body(e.query.body, 0, active)
			case "excluded":
			case "returning":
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

	#column(alias: string, column: string, active: ReadonlySet<string>): TypeRef | undefined {
		const item = this.#items.get(alias)
		switch (item?.kind) {
			case "table":
			case "read":
				return typeof item.table === "string"
					? undefined
					: this.#installed.get(storedColumnKey(nameKey(item.table), column))
			case "view":
				return undefined
			case "probe": {
				const driven = item.columns.find((c) => c.as === column)
				return driven === undefined
					? undefined
					: this.#installed.get(storedColumnKey(nameKey(item.table), driven.read))
			}
			case "derived": {
				const p = selectColumns(item.query).indexOf(column)
				return p < 0 ? undefined : this.body(item.query.body, p, active)
			}
			case "values": {
				const p = item.columns.indexOf(column)
				return p < 0 ? undefined : this.#common(item.rows.map((row) => this.#cell(row[p], active)))
			}
			case "cte":
				return this.#cte(item.name, column, active)
			case "context":
				return item.columns.find((c) => c.column.name === column)?.column.type
			case "enclosing":
			case "transition":
			case "function":
			case "arrays":
			case undefined:
				return undefined
		}
	}

	#cell(e: Expr | undefined, active: ReadonlySet<string>): TypeRef | undefined {
		return e === undefined ? undefined : this.expr(e, active)
	}

	/** A data-modifying CTE's columns are its RETURNING targets', which no derived definition reads: unknown. */
	#cte(name: string, column: string, active: ReadonlySet<string>): TypeRef | undefined {
		const cte = this.#ctes.get(name)
		if (cte?.query.kind !== "select") {
			return undefined
		}
		const p = selectColumns(cte.query).indexOf(column)
		const key = `${name}\u0000${column}`
		return p < 0 || active.has(key)
			? undefined
			: this.body(cte.query.body, p, new Set([...active, key]))
	}
}

/**
 * The PostgreSQL type the query `query`, lowered from `dag`, delivers at an output position, undefined where the
 * statement does not fix it (Delivered), each column of a relation `dag` reads at the type it is installed at.
 */
export const deliveredTypes = (
	query: Select,
	dag: RelDag,
	names: PhysicalNames
): ((position: number) => TypeRef | undefined) => {
	const delivered = new Delivered(
		query,
		installedColumns(dag, unnarrowed, names, (node) => names.relation(node.relation))
	)
	return (position) => delivered.body(query.body, position, new Set())
}

/**
 * The PostgreSQL type an expression over the one FROM item `item` delivers, undefined where the statement does not fix
 * it (Delivered), its installed columns' types `installed`: a set operation's arm's term over the arm's source.
 */
export const deliveredOver = (
	item: FromSource,
	installed: ReadonlyMap<StoredColumnKey, TypeRef>
): ((e: Expr) => TypeRef | undefined) => {
	const delivered = new Delivered(operandSelect(core(unitTargets, [item], [])), installed)
	return (e) => delivered.expr(e, new Set())
}
