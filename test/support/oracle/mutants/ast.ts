import * as Result from "@bjornpagen/grizzle-text/base/result"
import { Array as Arr } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import type { NodeId } from "#compiler/core/ids.ts"
import type {
	ConservativeProgram,
	ConservativeStatement
} from "#compiler/lower/conservative/types.ts"
import { traverseTree } from "#compiler/runtime/lower/tree.ts"
import type {
	Among,
	CoreProjection,
	Expr,
	FromItem,
	FromSource,
	JoinStep,
	OperandBody,
	OperandSelect,
	Select,
	SelectCore,
	SetOperand,
	SetOperation,
	Target
} from "#compiler/sql/ast.ts"
import { ctesOfWith, presentItems, readConditions } from "#compiler/sql/ast.ts"
import {
	amongArray,
	amongCondition,
	amongRows,
	and,
	rewrittenDerived,
	rewrittenInside,
	setQueryOf,
	withArms
} from "#compiler/sql/build.ts"
import { emit, costChosen } from "#compiler/sql/emit.ts"

/** The node each relation alias of a statement names. */
export const aliasOrigins = (
	statement: Pick<ConservativeStatement, "sql">
): ReadonlyMap<string, NodeId> => {
	const out = new Map<string, NodeId>()
	for (const entry of statement.sql.nameMap) {
		if (entry.role === "relation" && entry.origin.kind === "node") {
			out.set(entry.name, entry.origin.node)
		}
	}
	return out
}

interface VisitContext {
	/** Beneath an EXISTS or NOT EXISTS subquery: an emptiness observation. */
	readonly underExists: boolean
}

/** A statement's own top level, beneath no EXISTS. */
export const topLevelContext: VisitContext = { underExists: false }

export interface Visitor {
	/** The query of a derived FROM item, its own derived items already visited; `node` is what its alias names. */
	readonly derived: (
		query: OperandSelect,
		node: NodeId | undefined,
		ctx: VisitContext
	) => OperandSelect
	/** Every core, after its FROM items and subqueries. */
	readonly core: (core: SelectCore, ctx: VisitContext) => SelectCore
}

/** The visitor that rewrites nothing, which a visitor of one part spreads. */
export const identityVisitor: Visitor = { derived: (query) => query, core: (core) => core }

const sameArray = <A>(a: ReadonlyArray<A>, b: ReadonlyArray<A>): boolean =>
	a.length === b.length && Arr.every(a, (x, i) => x === b[i])

const mapArray = <A>(items: ReadonlyArray<A>, f: (a: A) => A): ReadonlyArray<A> => {
	const out = Arr.map(items, f)
	return sameArray(out, items) ? items : out
}

const mapNonEmptyArray = <A>(
	items: Arr.NonEmptyReadonlyArray<A>,
	f: (a: A) => A
): Arr.NonEmptyReadonlyArray<A> => {
	const out = Arr.map(items, f)
	return sameArray(out, items) ? items : out
}

class Rewriter {
	readonly origins: ReadonlyMap<string, NodeId>
	readonly visitor: Visitor

	constructor(origins: ReadonlyMap<string, NodeId>, visitor: Visitor) {
		this.origins = origins
		this.visitor = visitor
	}

	select(s: OperandSelect, ctx: VisitContext): OperandSelect {
		const w = s.with
		const nextCtes =
			w.kind === "none"
				? undefined
				: mapNonEmptyArray(w.ctes, (cte) => {
						if (cte.query.kind !== "select") {
							return cte
						}
						const q = this.select(cte.query, ctx)
						return q === cte.query ? cte : { ...cte, query: q }
					})
		const body = this.body(s.body, ctx)
		if (body === s.body && (w.kind === "none" || nextCtes === w.ctes)) {
			return s
		}
		const out: OperandSelect = { ...s, body }
		return w.kind === "none" || nextCtes === undefined
			? out
			: { ...out, with: { ...w, ctes: nextCtes } }
	}

	body(b: OperandBody, ctx: VisitContext): OperandBody {
		switch (b.kind) {
			case "core":
				return this.core(b, ctx)
			case "setOp": {
				const [first, second, ...rest] = b.arms
				const arms: SetOperation["arms"] = [
					this.operand(first, ctx),
					this.operand(second, ctx),
					...Arr.map(rest, (arm) => this.operand(arm, ctx))
				]
				return sameArray(arms, b.arms) ? b : withArms(b, arms)
			}
			case "select":
				return this.select(b, ctx)
		}
	}

	operand(o: SetOperand, ctx: VisitContext): SetOperand {
		return o.kind === "core" ? this.core(o, ctx) : this.select(o, ctx)
	}

	core(c: SelectCore, ctx: VisitContext): SelectCore {
		const from = mapArray(c.from, (f) => this.from(f, ctx))
		const where = mapArray(c.where, (e) => this.expr(e, ctx))
		const among = mapArray(c.among, (m) => this.among(m, ctx))
		const having = mapArray(c.having, (e) => this.expr(e, ctx))
		const target = (t: Target): Target => {
			const e = this.expr(t.expr, ctx)
			return e === t.expr ? t : { ...t, expr: e }
		}
		const projection: CoreProjection =
			c.distinct !== false
				? { distinct: c.distinct, targets: mapNonEmptyArray(c.targets, target) }
				: c.rows === "operand"
					? { distinct: false, rows: c.rows, targets: mapArray(c.targets, target) }
					: { distinct: false, rows: c.rows, targets: mapArray(c.targets, target) }
		let next: SelectCore = c
		if (
			from !== c.from ||
			where !== c.where ||
			among !== c.among ||
			having !== c.having ||
			projection.targets !== c.targets
		) {
			next = { kind: "core", from, where, among, groupBy: c.groupBy, having, ...projection }
		}
		return this.visitor.core(next, ctx)
	}

	/**
	 * A membership's columns and rows, as an ARRAY's query is visited (sql/ast.ts Among): its rows' FROM, WHERE and keys,
	 * in the order a core's are. Its rows are a set by their type: a membership asks whether a tuple is among them,
	 * whatever their multiplicity, so no emptiness observation reaches into them, and they are visited at a statement's
	 * own level, beneath no EXISTS, whatever stands around the membership.
	 */
	among(m: Among, ctx: VisitContext): Among {
		const valued = mapNonEmptyArray(m.columns, (c) => {
			const expr = this.expr(c.expr, ctx)
			return expr === c.expr ? c : { ...c, expr }
		})
		const from = mapArray(m.from, (f) => this.from(f, topLevelContext))
		const where = mapArray(m.where, (e) => this.expr(e, topLevelContext))
		const columns = mapNonEmptyArray(valued, (c) => {
			const key = this.expr(c.key, topLevelContext)
			return key === c.key ? c : { ...c, key }
		})
		return columns === m.columns && from === m.from && where === m.where
			? m
			: rewrittenInside(m, () => ({ columns, from, where }))
	}

	from(f: FromItem, ctx: VisitContext): FromItem {
		if (f.kind !== "joins") {
			return this.source(f, ctx)
		}
		const first = this.source(f.first, ctx)
		const steps = mapNonEmptyArray(f.steps, (step): JoinStep => {
			const source = this.source(step.source, ctx)
			if (step.kind === "cross") {
				return source === step.source ? step : { ...step, source }
			}
			const on = this.expr(step.on, ctx)
			return source === step.source && on === step.on ? step : { ...step, source, on }
		})
		return first === f.first && steps === f.steps ? f : { ...f, first, steps }
	}

	source(f: FromSource, ctx: VisitContext): FromSource {
		switch (f.kind) {
			case "derived": {
				const inner = this.select(f.query, ctx)
				const visited = this.visitor.derived(inner, this.origins.get(f.alias), ctx)
				return visited === f.query ? f : rewrittenDerived(f, () => visited)
			}
			case "cte":
			case "enclosing":
			case "transition":
			case "function":
			case "arrays":
			case "table":
			case "read":
			case "view":
			case "probe":
			case "values":
			case "context":
				return f
		}
	}

	expr(e: Expr, ctx: VisitContext): Expr {
		switch (e.kind) {
			case "exists": {
				const q = rewrittenInside(e.query, (query) =>
					this.select(query, { ...ctx, underExists: true })
				)
				return q === e.query ? e : { ...e, query: q }
			}
			case "subquery": {
				const q = rewrittenInside(e.query, (query) => this.select(query, ctx))
				return q === e.query ? e : { ...e, query: q }
			}
			case "array": {
				const q = this.select(e.query, ctx)
				return q === e.query
					? e
					: {
							...e,
							query: rewrittenInside(e.query, () =>
								setQueryOf(q, "a mutant's rewrite of an ARRAY query")
							)
						}
			}
			case "binary": {
				const left = this.expr(e.left, ctx)
				const right = this.expr(e.right, ctx)
				return left === e.left && right === e.right ? e : { ...e, left, right }
			}
			case "equalsAny": {
				const expr = this.expr(e.expr, ctx)
				const array = this.expr(e.array, ctx)
				return expr === e.expr && array === e.array ? e : { ...e, expr, array }
			}
			case "among":
				return this.expr(amongCondition(e.among), ctx)
			case "and":
			case "or": {
				const args = mapNonEmptyArray(e.args, (a) => this.expr(a, ctx))
				return args === e.args ? e : { ...e, args }
			}
			case "not":
			case "negate":
			case "isTrue":
			case "isNotNull":
			case "complement":
			case "lowerAscii":
			case "cast":
			case "access": {
				const inner = this.expr(e.expr, ctx)
				return inner === e.expr ? e : { ...e, expr: inner }
			}
			case "nullif": {
				const inner = this.expr(e.expr, ctx)
				const absent = this.expr(e.absent, ctx)
				return inner === e.expr && absent === e.absent ? e : { ...e, expr: inner, absent }
			}
			case "subscript": {
				const array = this.expr(e.array, ctx)
				const index = this.expr(e.index, ctx)
				return array === e.array && index === e.index ? e : { ...e, array, index }
			}
			case "attribute":
			case "between":
			case "call":
			case "case":
			case "simpleCase":
			case "exhaustiveCase":
			case "collate":
			case "column":
			case "domainValue":
			case "excluded":
			case "field":
			case "greatest":
			case "coalesce":
			case "inList":
			case "least":
			case "literal":
			case "param":
			case "clock":
			case "plSpecial":
			case "plVar":
			case "returning":
			case "rowCompare":
			case "composite":
			case "imageDiffers":
			case "rowJson":
			case "user":
			case "regclass":
				return e
		}
	}
}

/**
 * A statement with `visitor` applied bottom-up; the same object when nothing changed. A statement's rows are a set, so a
 * visitor that leaves them a plain operand is a defect of the visitor: a mutant claims a proof its rows lack instead.
 */
export const rewriteSelect = (
	select: Select,
	origins: ReadonlyMap<string, NodeId>,
	visitor: Visitor,
	ctx: VisitContext
): Select =>
	setQueryOf(
		new Rewriter(origins, visitor).select(select, ctx),
		"a mutant's rewrite of a statement"
	)

/** A query that stands as an operand, a CTE's or a derived table's, with `visitor` applied bottom-up (rewriteSelect). */
export const rewriteOperand = (
	select: OperandSelect,
	origins: ReadonlyMap<string, NodeId>,
	visitor: Visitor,
	ctx: VisitContext
): OperandSelect => new Rewriter(origins, visitor).select(select, ctx)

/**
 * A query whose body is a core that eliminates duplicates, a DISTINCT or a set of facts grouped by its targets and their
 * zeros' signs (ir/compare.ts factSet), with that elimination removed under a multiplicity certificate the analysis
 * never issued, the claim a wrong certificate makes; undefined when it has none to remove.
 */
export const withoutDistinct = (query: OperandSelect): OperandSelect | undefined => {
	const body = query.body
	if (body.kind !== "core") {
		return undefined
	}
	if (body.distinct === true) {
		return { ...query, body: { ...body, distinct: false, rows: "certified" } }
	}
	return body.distinct === false && body.rows === "facts"
		? { ...query, body: { ...body, rows: "certified", groupBy: [] } }
		: undefined
}

/** The conjuncts of a WHERE as its AND states them: the AND's operands, or the one condition itself; none of none. */
export const conjuncts = (where: ReadonlyArray<Expr>): ReadonlyArray<Expr> => {
	if (!Arr.isReadonlyArrayNonEmpty(where)) {
		return []
	}
	const e = and(where)
	return e.kind === "and" ? e.args : [e]
}

/** Whether a CASE's whens read a column of `alias` (readsAlias), in a when or a result. */
const whensRead = (
	whens: ReadonlyArray<{ readonly when: Expr; readonly result: Expr }>,
	alias: string
): boolean => Arr.some(whens, (w) => readsAlias(w.when, alias) || readsAlias(w.result, alias))

/** Whether an expression reads a column of `alias`, at any depth, subqueries included. */
export const readsAlias = (e: Expr, alias: string): boolean => {
	switch (e.kind) {
		case "column":
			return e.table === alias
		case "binary":
			return readsAlias(e.left, alias) || readsAlias(e.right, alias)
		case "equalsAny":
			return readsAlias(e.expr, alias) || readsAlias(e.array, alias)
		case "among":
			return readsAlias(e.among.columns[0].expr, alias) || readsAlias(amongArray(e.among), alias)
		case "and":
		case "or":
		case "greatest":
		case "least":
		case "coalesce":
			return Arr.some(e.args, (a) => readsAlias(a, alias))
		case "call":
			return (
				Arr.some(e.args, (a) => readsAlias(a, alias)) ||
				(e.star && e.filter !== undefined && readsAlias(e.filter, alias))
			)
		case "not":
		case "negate":
		case "isTrue":
		case "isNotNull":
		case "complement":
		case "lowerAscii":
		case "cast":
		case "collate":
		case "access":
			return readsAlias(e.expr, alias)
		case "nullif":
			return readsAlias(e.expr, alias) || readsAlias(e.absent, alias)
		case "subscript":
			return readsAlias(e.array, alias) || readsAlias(e.index, alias)
		case "between":
			return readsAlias(e.expr, alias) || readsAlias(e.low, alias) || readsAlias(e.high, alias)
		case "inList":
			return readsAlias(e.expr, alias) || Arr.some(e.list, (a) => readsAlias(a, alias))
		case "exists":
		case "subquery":
		case "array":
			return selectReads(e.query, alias)
		case "rowCompare":
		case "imageDiffers":
			return Arr.some(e.pairs, (pair) => Arr.some(pair, (a) => readsAlias(a, alias)))
		case "composite":
			return Arr.some(presentItems(e.items), (a) => readsAlias(a, alias))
		case "rowJson":
			return Arr.some(e.items, (a) => readsAlias(a, alias))
		case "case":
			return readsAlias(e.else, alias) || whensRead(e.whens, alias)
		case "simpleCase":
			return readsAlias(e.operand, alias) || readsAlias(e.else, alias) || whensRead(e.whens, alias)
		case "exhaustiveCase":
			return readsAlias(e.operand, alias) || whensRead(e.whens, alias)
		case "domainValue":
		case "excluded":
		case "field":
		case "literal":
		case "param":
		case "clock":
		case "plSpecial":
		case "plVar":
		case "returning":
		case "user":
		case "regclass":
			return false
		case "attribute":
			return readsAlias(e.record, alias)
	}
}

/** Whether a membership (sql/ast.ts Among) reads a column of `alias`: a column's expression or its rows. */
export const amongReads = (m: Among, alias: string): boolean =>
	Arr.some(m.columns, (c) => readsAlias(c.expr, alias)) || selectReads(amongRows(m), alias)

const fromReads = (f: FromItem, alias: string): boolean => {
	switch (f.kind) {
		case "derived":
			return selectReads(f.query, alias)
		case "function":
			return Arr.some(f.call.args, (a) => readsAlias(a, alias))
		case "arrays":
		case "context":
			return false
		case "values":
			return Arr.some(f.rows, (row) => Arr.some(row, (a) => readsAlias(a, alias)))
		case "joins":
			return (
				fromReads(f.first, alias) ||
				Arr.some(
					f.steps,
					(step) =>
						fromReads(step.source, alias) || (step.kind !== "cross" && readsAlias(step.on, alias))
				)
			)
		case "probe":
			return (
				Arr.some(f.by.columns, (c) => readsAlias(c.value, alias)) ||
				Arr.some(f.filter, (e) => readsAlias(e, alias))
			)
		case "cte":
		case "enclosing":
		case "transition":
		case "table":
		case "view":
			return false
		case "read":
			return readsOwnAccess(f, alias)
	}
}

/** Whether a bound read's conditions, its access's (readConditions) or its tuple id's, read `alias`. */
const readsOwnAccess = (f: Extract<FromItem, { readonly kind: "read" }>, alias: string): boolean =>
	f.access.kind === "tid"
		? readsAlias(f.access.at, alias)
		: Arr.some(readConditions(f), (c) => readsAlias(c, alias))

const bodyReads = (b: OperandBody, alias: string): boolean => {
	switch (b.kind) {
		case "core":
			return (
				Arr.some(b.targets, (t) => readsAlias(t.expr, alias)) ||
				Arr.some(b.from, (f) => fromReads(f, alias)) ||
				Arr.some(b.where, (w) => readsAlias(w, alias)) ||
				Arr.some(b.among, (m) => amongReads(m, alias)) ||
				Arr.some(b.groupBy, (g) => readsAlias(g, alias)) ||
				Arr.some(b.having, (h) => readsAlias(h, alias))
			)
		case "setOp":
			return Arr.some(b.arms, (arm) => bodyReads(arm, alias))
		case "select":
			return selectReads(b, alias)
	}
}

/** Whether a query reads a column of `alias` anywhere: an outer reference when the alias is not its own. */
const selectReads = (s: OperandSelect, alias: string): boolean =>
	bodyReads(s.body, alias) ||
	Arr.some(ctesOfWith(s.with), (c) => c.query.kind === "select" && selectReads(c.query, alias)) ||
	Arr.some(s.orderBy, (o) => readsAlias(o.expr, alias))

/**
 * Post-processing the conservative lowering's SQL AST: mutants are AST post-processors over conservative output.
 *
 * A mutant rewrites the statements the conservative lowering emitted, never the lowering itself, so the harness proves
 * that it catches a wrong rewrite of real output. Two facts of the conservative output make that precise:
 *
 * - every node is lowered to one query, and every consumer reads it as a derived table whose fresh alias the
 *   statement's name map attributes to the node (types.ts, sql/naming.ts): the query of a derived FROM item whose alias
 *   names node n is n's lowering;
 * - the AST is plain immutable data, so a rewrite rebuilds the spine it changes and keeps everything else by
 *   reference, and an unchanged statement is the same object.
 *
 * rewriteSelect walks a statement bottom-up, visiting the query of every derived FROM item with the node its alias
 * names and whether it lies beneath an EXISTS. A mutated statement is emitted again through the statement and text
 * audits (sql/emit.ts), with its name map and placeholders unchanged: a mutant changes which rows a statement returns,
 * never how the runner fills it.
 *
 * Applies a statement rewrite to every statement of a program and emits each changed one again.
 */
export const rewriteProgram = (
	program: ConservativeProgram,
	rewrite: (statement: ConservativeStatement) => Select
): Result.Result<ConservativeProgram, CompileError> => {
	const rewritten = (
		statement: ConservativeStatement
	): Result.Result<ConservativeStatement, CompileError> => {
		const ast = rewrite(statement)
		if (ast === statement.ast) {
			return Result.ok(statement)
		}
		return Result.map(emit(ast, statement.sql.nameMap, costChosen), (sql) => ({
			...statement,
			ast,
			sql
		}))
	}
	return Result.map(traverseTree(program.roots, rewritten), (roots): ConservativeProgram => ({
		roots,
		delivery: program.delivery
	}))
}
