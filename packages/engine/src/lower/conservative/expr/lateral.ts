import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import {
	type Among,
	type CoreProjection,
	type CorrelatedQuery,
	type Expr,
	type FromSource,
	type OperandSelect,
	type OverRows,
	overRowsOf,
	type Select,
	type SelectCore,
	type Target
} from "#compiler/sql/ast.ts"
import { col, lateralDerived, rewrittenInside } from "#compiler/sql/build.ts"
import { namedQuery, type NameOrigin, type NameSupply } from "#compiler/sql/naming.ts"
import { isOperandBinding } from "#compiler/sql/operands.ts"
import { identityHooks, transformExpr, transformSelect } from "#compiler/sql/transform.ts"

/** Whether an expression holds a call over many rows of a kind in `kinds`, anywhere, inside a subquery of it too. */
const holds = (e: Expr, kinds: ReadonlySet<OverRows>): boolean => {
	const found = new Set<OverRows>()
	transformExpr(e, {
		...identityHooks,
		expr: (x) => {
			const over = overRowsOf(x)
			if (over !== undefined) {
				found.add(over)
			}
			return x
		}
	})
	return [...found].some((k) => kinds.has(k))
}

const aggregates: ReadonlySet<OverRows> = new Set(["aggregate"])
const overRows: ReadonlySet<OverRows> = new Set(["aggregate", "window"])

/**
 * Where a core evaluates an expression: for every row of its FROM (`row`); for every row of its FROM as the key of the
 * row's group, a grouped core's GROUP BY items (`key`); for some of those rows, as a CASE evaluates its later conditions
 * and its results (`some`), the row in scope; or once per group, a grouped core's targets and HAVING and an ordered-set
 * aggregate's direct arguments (`group`), where no row of the FROM is but the group's key is.
 */
type Place = "row" | "key" | "some" | "group"

/** Where a CASE evaluates its later whens and its results, by where it is evaluated: some of the rows it is evaluated for. */
const branchPlaces: Readonly<Record<Place, Place>> = {
	row: "some",
	key: "some",
	some: "some",
	group: "group"
}

const bindingOrigin: NameOrigin = { kind: "internal", purpose: "an operand binding read laterally" }

/**
 * Each operand select the transform rebuilt, by its original as the lowering built it: what a core finds a binding by,
 * so one it names several times is one binding, however many times the transform rebuilt it.
 */
type Originals = ReadonlyMap<OperandSelect, OperandSelect>

/** The operand bindings one core's own expressions evaluate for every row, moved into its FROM, each once. */
class CoreBinder {
	readonly #supply: NameSupply
	readonly #grouped: boolean
	readonly #originals: Originals
	readonly #bound = new Map<OperandSelect, Expr>()
	readonly #keys = new Set<OperandSelect>()
	readonly laterals: Array<FromSource> = []

	constructor(supply: NameSupply, grouped: boolean, originals: Originals) {
		this.#supply = supply
		this.#grouped = grouped
		this.#originals = originals
	}

	/**
	 * The column a binding's query is read from: its LATERAL item's, the item added the first time the core names the
	 * binding, by its original query (Originals).
	 */
	#column(query: CorrelatedQuery<OperandSelect>): Expr {
		const original = this.#originals.get(query) ?? query
		const seen = this.#bound.get(original)
		if (seen !== undefined) {
			return seen
		}
		const alias = this.#supply.relation(bindingOrigin)
		const column = this.#supply.column(bindingOrigin)
		this.laterals.push(
			lateralDerived(
				{ query: rewrittenInside(query, (q) => namedQuery(q, [column])), holds: "nothing" },
				alias,
				true
			)
		)
		const read = col(alias, column)
		this.#bound.set(original, read)
		return read
	}

	/**
	 * Where a call's arguments are evaluated: for every row of the FROM when the call computes over those rows, an
	 * aggregate's in a core that groups and a window call's in one that does not, but an ordered-set aggregate's direct
	 * arguments, once per group; where the call is, otherwise.
	 */
	#arguments(e: Expr & { readonly kind: "call" }, place: Place): Place {
		const over = overRowsOf(e)
		const perRow =
			(over === "aggregate" && this.#grouped && (e.star || e.withinGroup.length === 0)) ||
			(over === "window" && !this.#grouped)
		return perRow ? "row" : place
	}

	/**
	 * A binding a core evaluates for some of its rows, read from its LATERAL item where the core binds it for every row
	 * (`#bound`), as the zero test of a float sum's argument and the zero it sums, which name one binding: the value is
	 * the row's already, and a scalar subquery would compute it again in a SubPlan. Undefined where the core binds it
	 * for no row, a guarded form's exact path above all, which stays the subquery its branch alone runs.
	 */
	#boundRead(query: OperandSelect): Expr | undefined {
		return this.#bound.get(this.#originals.get(query) ?? query)
	}

	/** The column of a binding a GROUP BY item names (`key`): bound for every row, and a key of the row's group. */
	#key(query: CorrelatedQuery<OperandSelect>): Expr {
		const read = this.#column(query)
		this.#keys.add(this.#originals.get(query) ?? query)
		return read
	}

	/**
	 * A binding a grouped core evaluates once per group, read from its LATERAL item where a GROUP BY item binds it
	 * (`#keys`): the column is a key of the group, which the group's targets may read, and a scalar subquery would compute
	 * it again in a SubPlan for every row, where the facts' grouping (ir/compare.ts factSet) names a target's binding in
	 * its zero sign too. Undefined for any other binding, whose LATERAL column no group holds one value of.
	 */
	#keyRead(query: OperandSelect): Expr | undefined {
		const original = this.#originals.get(query) ?? query
		return this.#keys.has(original) ? this.#bound.get(original) : undefined
	}

	/**
	 * A CASE's whens: the first when at the CASE's own place, as every row evaluates it, and every later when and every
	 * result at its branch's (branchPlaces); the same array where none moved.
	 */
	#whens(
		whens: NonEmptyReadonlyArray<{ readonly when: Expr; readonly result: Expr }>,
		place: Place
	): NonEmptyReadonlyArray<{ readonly when: Expr; readonly result: Expr }> {
		const moved = mapNonEmpty(whens, (w, i) => {
			const when = this.expr(w.when, i === 0 ? place : branchPlaces[place])
			const result = this.expr(w.result, branchPlaces[place])
			return when === w.when && result === w.result ? w : { when, result }
		})
		return moved.every((w, i) => w === whens[i]) ? whens : moved
	}

	readonly expr = (e: Expr, place: Place): Expr => {
		const at = (x: Expr): Expr => this.expr(x, place)
		switch (e.kind) {
			case "subquery":
				if (!isOperandBinding(e.query) || holds(e, overRows)) {
					return e
				}
				switch (place) {
					case "row":
						return this.#column(e.query)
					case "key":
						return this.#key(e.query)
					case "some":
						return this.#boundRead(e.query) ?? e
					case "group":
						return this.#keyRead(e.query) ?? e
				}
			case "cast":
			case "access":
			case "collate":
			case "negate":
			case "not":
			case "isNotNull":
			case "isTrue":
			case "complement":
			case "lowerAscii": {
				const inner = at(e.expr)
				return inner === e.expr ? e : { ...e, expr: inner }
			}
			case "binary": {
				const left = at(e.left)
				const right = at(e.right)
				return left === e.left && right === e.right ? e : { ...e, left, right }
			}
			case "and":
			case "or":
			case "greatest":
			case "least":
			case "coalesce": {
				const args = mapNonEmpty(e.args, at)
				return args.every((a, i) => a === e.args[i]) ? e : { ...e, args }
			}
			case "between": {
				const expr = at(e.expr)
				const low = at(e.low)
				const high = at(e.high)
				return expr === e.expr && low === e.low && high === e.high ? e : { ...e, expr, low, high }
			}
			case "inList": {
				const expr = at(e.expr)
				const [first, second, ...rest] = e.list
				const list: readonly [Expr, Expr, ...Array<Expr>] = [at(first), at(second), ...rest.map(at)]
				return expr === e.expr && list.every((a, i) => a === e.list[i]) ? e : { ...e, expr, list }
			}
			case "equalsAny": {
				const expr = at(e.expr)
				const array = at(e.array)
				return expr === e.expr && array === e.array ? e : { ...e, expr, array }
			}
			case "among": {
				const [column] = e.among.columns
				const expr = at(column.expr)
				return expr === column.expr
					? e
					: { ...e, among: { ...e.among, columns: [{ ...column, expr }] } }
			}
			case "rowCompare":
			case "imageDiffers": {
				const pairs = mapNonEmpty(e.pairs, (pair) => {
					const [l, r] = pair
					const left = at(l)
					const right = at(r)
					return left === l && right === r ? pair : ([left, right] as const)
				})
				return pairs.every((p, i) => p === e.pairs[i]) ? e : { ...e, pairs }
			}
			case "composite": {
				const items = mapNonEmpty(e.items, (item) => (item.kind === "absent" ? item : at(item)))
				return items.every((a, i) => a === e.items[i]) ? e : { ...e, items }
			}
			case "rowJson": {
				const items = mapNonEmpty(e.items, at)
				return items.every((a, i) => a === e.items[i]) ? e : { ...e, items }
			}
			case "nullif": {
				const expr = at(e.expr)
				const absent = at(e.absent)
				return expr === e.expr && absent === e.absent ? e : { ...e, expr, absent }
			}
			case "subscript": {
				const array = at(e.array)
				const index = at(e.index)
				return array === e.array && index === e.index ? e : { ...e, array, index }
			}
			case "attribute": {
				const record = at(e.record)
				return record === e.record ? e : { ...e, record }
			}
			case "case": {
				const whens = this.#whens(e.whens, place)
				const otherwise = this.expr(e.else, branchPlaces[place])
				return whens === e.whens && otherwise === e.else ? e : { ...e, whens, else: otherwise }
			}
			case "simpleCase": {
				const operand = at(e.operand)
				const whens = this.#whens(e.whens, place)
				const otherwise = this.expr(e.else, branchPlaces[place])
				return operand === e.operand && whens === e.whens && otherwise === e.else
					? e
					: { ...e, operand, whens, else: otherwise }
			}
			case "exhaustiveCase": {
				const operand = at(e.operand)
				const whens = this.#whens(e.whens, place)
				return operand === e.operand && whens === e.whens ? e : { ...e, operand, whens }
			}
			case "call": {
				const inner = this.#arguments(e, place)
				if (e.star) {
					const filter = e.filter === undefined ? undefined : this.expr(e.filter, inner)
					return filter === e.filter ? e : { ...e, filter }
				}
				const args = e.args.map((a) => this.expr(a, inner))
				return args.every((a, i) => a === e.args[i]) ? e : { ...e, args }
			}
			case "column":
			case "excluded":
			case "returning":
			case "param":
			case "clock":
			case "literal":
			case "exists":
			case "array":
			case "domainValue":
			case "user":
			case "plVar":
			case "plSpecial":
			case "field":
			case "regclass":
				return e
		}
	}
}

/** A core's projection, each target rebuilt by `target`. */
const projected = (c: SelectCore, target: (t: Target) => Target): CoreProjection => {
	if (c.distinct === false) {
		return c.rows === "operand"
			? { distinct: false, rows: c.rows, targets: c.targets.map(target) }
			: { distinct: false, rows: c.rows, targets: c.targets.map(target) }
	}
	return { distinct: c.distinct, targets: mapNonEmpty(c.targets, target) }
}

/**
 * A core whose own expressions' operand bindings that it evaluates for every row of its FROM are LATERAL items of that
 * FROM: its WHERE's; its GROUP BY's; its targets' where it does not group; and the arguments of each call over rows, an
 * aggregate's where it groups and a window call's where it does not; and each of those bindings is read from its item
 * wherever else the core evaluates it for some rows, and a GROUP BY's wherever the core evaluates it once per group.
 * Its expressions are walked twice: the first walk binds what the core evaluates for every row (CoreBinder `#bound`),
 * so the second reads each such binding's column at every place it is named for some rows or for each group, one named
 * in a target before the WHERE or the GROUP BY binds it among them.
 */
const bindCore = (c: SelectCore, supply: NameSupply, originals: Originals): SelectCore => {
	const grouped =
		c.groupBy.length > 0 || c.having.length > 0 || c.targets.some((t) => holds(t.expr, aggregates))
	const binder = new CoreBinder(supply, grouped, originals)
	const place: Place = grouped ? "group" : "row"
	const bound = (): readonly [
		CoreProjection,
		ReadonlyArray<Expr>,
		ReadonlyArray<Among>,
		ReadonlyArray<Expr>,
		ReadonlyArray<Expr>
	] => [
		projected(c, (t) => {
			const expr = binder.expr(t.expr, place)
			return expr === t.expr ? t : { ...t, expr }
		}),
		c.where.map((w) => binder.expr(w, "row")),
		c.among.map((a) => ({
			...a,
			columns: mapNonEmpty(a.columns, (column) => ({
				...column,
				expr: binder.expr(column.expr, "row")
			}))
		})),
		c.groupBy.map((g) => binder.expr(g, "key")),
		c.having.map((h) => binder.expr(h, "group"))
	]
	bound()
	if (binder.laterals.length === 0) {
		return c
	}
	const [projection, where, among, groupBy, having] = bound()
	return {
		kind: "core",
		...projection,
		from: [...c.from, ...binder.laterals],
		where,
		among,
		groupBy,
		having
	}
}

/**
 * `query` with each operation's operand binding (total.ts bindOperands) read once per row: a scalar subquery binding a
 * compound operand is a SubPlan PostgreSQL runs again for every row that evaluates it, so wherever a core evaluates a
 * binding for every row of its FROM, the binding moves into that FROM as a LATERAL derived table of its one row, named
 * from `supply`, the statement's own, and the expression reads its column. PostgreSQL pulls the binding's query up into
 * the core, so the operation's form is computed in the core's own row, and the operand row, which OFFSET 0 keeps a
 * subquery, is read once per row.
 *
 * A core evaluates an expression for every row of its FROM in its WHERE, in its GROUP BY, in its targets where it does
 * not group, and in the arguments of a call over those rows (bindCore). A grouped core evaluates its targets and its
 * HAVING once per group, where a binding a GROUP BY item binds is the group's key, so they read its column: a set of
 * facts groups by each target and by each float target's zero sign (ir/compare.ts factSet), which names the target's
 * binding again, and without its column both would compute it in a SubPlan for every row. A CASE evaluates its operand and its first condition for every
 * row, and its later conditions and its results only for the rows that reach them, so a binding there stays a scalar
 * subquery, run only where its branch is taken: the exact path of a guarded form above all, which its fast test spares
 * nearly every row, and whose evaluation a branch it does not reach may never ask for. A binding the core evaluates for
 * every row too is its row's value already, so a branch reads its column, never a SubPlan computing it again: a float
 * sum's zero, CASE WHEN x = 0 THEN x ELSE 0 END over its rows (group/index.ts zerosSum), names its argument in its
 * first condition and in its result. A binding that holds a call over
 * rows stays too, since a FROM item computes none of its core's. Every core is bound so, inner cores first, the
 * binding's own core and its operand row among them, so an operand that is itself a binding is read laterally in the
 * operand row.
 *
 * One binding a core names several times, as an aggregate's rounded total names its sum (total.ts roundToFloat), is one
 * LATERAL item: the core finds its bindings by their original queries (Originals), however many times the transform
 * rebuilt them. A core the lowering shares between two cores, an operand two operations of a term read, is bound anew
 * at each, its LATERAL items named afresh from the statement's supply, since a statement defines no name twice
 * (lower/shapes/index.ts); the transform's work is the printed statement's size, which prints the shared core at each.
 */
export const bindLaterally = (query: Select, supply: NameSupply): Select => {
	const originals = new Map<OperandSelect, OperandSelect>()
	return transformSelect(query, {
		...identityHooks,
		core: (c) => bindCore(c, supply, originals),
		select: (s, original) => {
			originals.set(s, original)
			return s
		}
	})
}
