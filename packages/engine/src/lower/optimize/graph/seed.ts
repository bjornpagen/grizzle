import { appendAll, sameOrder } from "@bjornpagen/grizzle-text/base/array"
import { canonicalEquals, sameUnder } from "#compiler/core/canonical.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import { certificate, nodePremises } from "#compiler/ir/certificate.ts"
import { columnReads, type ColumnRef, type DefinedOp, type ScalarExpr } from "#compiler/ir/expr.ts"
import type { Cell, EditNode, EditRefs, HeadingColumn, KindOver } from "#compiler/ir/rel.ts"
import { baseOf, sameScalarType } from "#compiler/ir/scalar.ts"
import { conjuncts } from "#compiler/logical/props.ts"
import { DagEditor, paramRefs } from "#compiler/lower/optimize/demand/editor.ts"
import {
	type FinishedAnalyses,
	finishedAnalyses,
	measureOverFinished,
	overFinished,
	type Potential,
	type RewriteCx,
	type Rule
} from "#compiler/lower/optimize/demand/frame.ts"
import { carriedColumns, positiveLinear } from "#compiler/lower/shapes/attach-recursive/carried.ts"
import { definedIdOf, overloadOf } from "#compiler/scalar/compute/registry.ts"
import { plainType } from "#compiler/scalar/native.ts"

/**
 * Proved root pushdown: a predicate on a completed recursion's carried columns placed in its seed.
 *
 * A bound root is pushed into a recursion's seed only when equivalence is proved. An endpoint filter is not
 * automatically a seed filter, and a predicate on final results is not automatically safe at every intermediate
 * vertex. The proof here is the carried-column argument (shapes/attach-recursive/carried.ts): when the step delivers
 * a state column unchanged from the state it extends, every state of the fixed point has its seed's value in that
 * column. With positive linear feedback every state has a derivation from one seed through states that all share
 * that seed's carried values, so for a predicate p over carried columns only
 *
 *   sigma_p(lfp(B, T)) = lfp(sigma_p(B), T)
 *
 * and the recursion seeded by sigma_p(B) explores only the roots the consumer keeps. The column the traversal advances
 * (the endpoint) is not carried, so an endpoint filter never moves (the generator's endFilterIntoSeed mutant), nor
 * does a predicate the step must satisfy at every state (neFilterIntoStep): only a carried column is a seed filter.
 *
 * The sites, each a predicate the consumer applies to a recursion R it alone reads:
 *
 * - graph.seedPushdown.filter: a conjunct of a filter directly over R;
 * - graph.seedPushdown.constant: a constant an occurrence of R in a region fixes a column to, `match(R, { root: p })`;
 * - graph.seedPushdown.region: a conjunct of a filter over a region that reads only region variables bound by one
 *   occurrence of R, `match(R, { root, node }).where(Logic.eq(root, p))`.
 *
 * Each conjunct reads R's columns or its region variables and parameters, nothing correlated; and every column it reads must be
 * carried, so the predicate on the seed is the predicate on the state: a predicate over carried columns is a function
 * of their values, since no reading grizzle emits sees more than a value (registry.ts OperandReading). R must be read only by the site's node, through one data input (a region
 * matching R twice reads it twice, DagEditor.readersIn), so restricting R changes no other consumer; it is never a
 * root, never on another recursion's step (the frame skips the feedback region), and its feedback is positive and
 * linear. The predicate is added to R's base as a filter and also stays where it was: the consumer's predicate is then
 * implied, and keeping it changes nothing and needs no proof that the consumer's own value is the state's.
 *
 * Potential (seedPotential): the site predicates not yet in their recursion's seed. A push places the predicate in the
 * seed, and the new seed filter's own sites, each a recursion inside R's base, in theirs, down to the last recursion
 * the predicate reaches, so a push closes sites and opens none.
 */
const seedRules = {
	filter: "graph.seedPushdown.filter",
	constant: "graph.seedPushdown.constant",
	region: "graph.seedPushdown.region"
} as const

type Recursive = KindOver<"Recursive", EditRefs>

/** A predicate the consumer of a recursion applies, and how it reads over the recursion's base. */
interface Site {
	readonly rule: (typeof seedRules)[keyof typeof seedRules]
	/** The cell that applies it: a filter or a region. */
	readonly at: Cell
	/** The recursion's cell, and the recursion it holds. */
	readonly recursive: Cell
	readonly rec: Recursive
	/** The predicate as it is spelled at the site: a filter conjunct, or a constant's expression. */
	readonly expr: ScalarExpr
	readonly form: SiteForm
}

/**
 * How a site's predicate reads the recursion's state: a filter conjunct through the state column each of its column
 * references reads, or a constant an occurrence fixes the state column `column` to (the base's column of that name),
 * compared by the native equality `op`.
 */
type SiteForm =
	| { readonly kind: "conjunct"; readonly column: (ref: ColumnRef) => FieldName | undefined }
	| { readonly kind: "constant"; readonly column: HeadingColumn; readonly op: DefinedOp }

/** Whether `reader` is the one consumer of the recursion `cell` holds, which is no root and off every feedback. */
const readOnlyBy = (cx: RewriteCx, cell: Cell, reader: Cell): boolean => {
	const ed = cx.editor
	if (cell.current.kind !== "Recursive" || ed.isRoot(cell) || cx.cells.feedback.has(cell)) {
		return false
	}
	const readers = cx.cells.readers(cell)
	return readers.length === 1 && readers[0] === reader
}

/**
 * Whether the cells alone admit a site at `cell` (sitesAt): a filter over a recursion it alone reads, or over a region
 * one of whose occurrences scans such a recursion, or a region scanning one.
 */
const seedable = (cx: RewriteCx, cell: Cell): boolean => {
	const node = cell.current
	const scansOne = (region: KindOver<"MatchRegion", EditRefs>, regionCell: Cell): boolean =>
		region.occurrences.some((o) => readOnlyBy(cx, o.source, regionCell))
	if (node.kind === "MatchRegion") {
		return scansOne(node, cell)
	}
	if (node.kind !== "Filter") {
		return false
	}
	const input = node.input.current
	return (
		readOnlyBy(cx, node.input, cell) ||
		(input.kind === "MatchRegion" && scansOne(input, node.input))
	)
}

/**
 * The recursion `cell` holds when `reader` reads it as its one consumer, provably restrictable at its seed, with its
 * carried columns of types whose equal values print alike.
 */
const restrictable = (
	cx: RewriteCx,
	analyses: FinishedAnalyses,
	cell: Cell,
	reader: Cell
): ReadonlySet<FieldName> | undefined => {
	const node = cell.current
	if (node.kind !== "Recursive" || !readOnlyBy(cx, cell, reader)) {
		return undefined
	}
	if (cx.cells.lateral(cell)) {
		return undefined
	}
	/** The recursion as the current DAG holds it, whose step the carried-column argument reads. */
	const finished = analyses.dag.node(cell)
	if (finished.kind !== "Recursive" || !positiveLinear(finished)) {
		return undefined
	}
	const names = new Set(node.base.current.heading.map((c) => c.name))
	if (!node.heading.every((c) => names.has(c.name))) {
		return undefined
	}
	const carried = carriedColumns(finished)
	return new Set(node.heading.filter((c) => carried.has(c.name)).map((c) => c.name))
}

/**
 * Whether a conjunct reads, apart from parameters and literals, only columns `column` maps to `allowed` state
 * columns, at least one of them.
 */
const readsOnly = (
	expr: ScalarExpr,
	column: (ref: ColumnRef) => FieldName | undefined,
	allowed: ReadonlySet<FieldName>
): boolean => {
	const refs = columnReads([expr])
	return (
		refs.length > 0 &&
		refs.every((r) => {
			const c = column(r)
			return c !== undefined && allowed.has(c)
		})
	)
}

const filterSites = (
	cx: RewriteCx,
	analyses: FinishedAnalyses,
	cell: Cell,
	f: KindOver<"Filter", EditRefs>
): ReadonlyArray<Site> => {
	const inputCell = f.input
	const input = inputCell.current
	if (input.kind === "Recursive") {
		const allowed = restrictable(cx, analyses, inputCell, cell)
		if (allowed === undefined) {
			return []
		}
		const column = (ref: ColumnRef) => (ref.node === inputCell.id ? ref.name : undefined)
		return conjuncts(f.pred)
			.filter((c) => readsOnly(c, column, allowed))
			.map((expr) => ({
				rule: seedRules.filter,
				at: cell,
				recursive: inputCell,
				rec: input,
				expr,
				form: { kind: "conjunct", column }
			}))
	}
	if (input.kind !== "MatchRegion") {
		return []
	}
	/** A conjunct over region variables that one occurrence of a recursion binds. */
	const out: Array<Site> = []
	for (const o of input.occurrences) {
		const rec = o.source.current
		if (rec.kind !== "Recursive") {
			continue
		}
		const allowed = restrictable(cx, analyses, o.source, inputCell)
		if (allowed === undefined) {
			continue
		}
		const byName = new Map(
			input.vars.flatMap((v) => {
				const bound = o.bindings.find((b) => b.var.id === v.id && allowed.has(b.column))
				return bound !== undefined &&
					rec.heading.some((c) => c.name === bound.column && sameScalarType(v.type, c.type))
					? [[v.name, bound.column] as const]
					: []
			})
		)
		const column = (ref: ColumnRef) =>
			ref.node === inputCell.id ? byName.get(ref.name) : undefined
		appendAll(
			out,
			conjuncts(f.pred)
				.filter((expr) => readsOnly(expr, column, allowed))
				.map((expr): Site => ({
					rule: seedRules.region,
					at: cell,
					recursive: o.source,
					rec,
					expr,
					form: { kind: "conjunct", column }
				}))
		)
	}
	return out
}

const constantSites = (
	cx: RewriteCx,
	analyses: FinishedAnalyses,
	cell: Cell,
	region: KindOver<"MatchRegion", EditRefs>
): ReadonlyArray<Site> => {
	const out: Array<Site> = []
	for (const o of region.occurrences) {
		const rec = o.source.current
		if (rec.kind !== "Recursive") {
			continue
		}
		const allowed = restrictable(cx, analyses, o.source, cell)
		if (allowed === undefined) {
			continue
		}
		const baseHeading = rec.base.current.heading
		appendAll(
			out,
			o.constants.flatMap((c): ReadonlyArray<Site> => {
				if (!allowed.has(c.column) || columnReads([c.expr]).length > 0) {
					return []
				}
				const stateColumn = rec.heading.find((h) => h.name === c.column)
				const seedColumn = baseHeading.find((h) => h.name === c.column)
				const eq =
					stateColumn === undefined
						? undefined
						: overloadOf("eq", [baseOf(stateColumn.type).carrier, baseOf(c.expr.type).carrier])
				const eqId = eq === undefined ? undefined : definedIdOf(eq)
				return eqId === undefined || seedColumn === undefined
					? []
					: [
							{
								rule: seedRules.constant,
								at: cell,
								recursive: o.source,
								rec,
								expr: c.expr,
								form: { kind: "constant", column: seedColumn, op: eqId }
							}
						]
			})
		)
	}
	return out
}

const sitesAt = (cx: RewriteCx, analyses: FinishedAnalyses, cell: Cell): ReadonlyArray<Site> => {
	const node = cell.current
	if (node.kind === "Filter") {
		return filterSites(cx, analyses, cell, node)
	}
	if (node.kind === "MatchRegion") {
		return constantSites(cx, analyses, cell, node)
	}
	return []
}

/** The conjuncts of the filters stacked at a recursion's base, outermost first. */
const seedConjuncts = (rec: Recursive): ReadonlyArray<ScalarExpr> => {
	const out: Array<ScalarExpr> = []
	for (let n: EditNode = rec.base.current; n.kind === "Filter"; n = n.input.current) {
		appendAll(out, conjuncts(n.pred))
	}
	return out
}

/**
 * The base column a filter conjunct over the recursion's seed reads for each state column: the column of the same
 * name of whichever cell in the base's filter chain the conjunct names.
 */
const seedColumn = (rec: Recursive, ref: ColumnRef): FieldName | undefined => {
	for (let at = rec.base; ;) {
		if (at.id === ref.node) {
			return ref.name
		}
		const n = at.current
		if (n.kind !== "Filter") {
			return undefined
		}
		at = n.input
	}
}

/**
 * Whether `x`, read at the site, is `y`, read over the seed: the same tree, with each column reference reading the
 * same state column.
 */
const sameAtSeed = (
	rec: Recursive,
	column: (ref: ColumnRef) => FieldName | undefined,
	x: ScalarExpr,
	y: ScalarExpr
): boolean => {
	if (x.kind !== y.kind || x.args.length !== y.args.length || !canonicalEquals(x.type, y.type)) {
		return false
	}
	const argsAlike = (): boolean =>
		x.args.every((arg, i) => {
			const other = y.args[i]
			return other !== undefined && sameAtSeed(rec, column, arg, other)
		})
	switch (x.kind) {
		case "column": {
			if (y.kind !== "column") {
				return false
			}
			const s = column(x.column)
			return s !== undefined && seedColumn(rec, y.column) === s
		}
		case "param":
			return y.kind === "param" && x.param === y.param && x.role === y.role
		case "literal":
			return y.kind === "literal" && canonicalEquals(x.value, y.value)
		case "op":
			return y.kind === "op" && x.op === y.op && argsAlike()
		case "cast":
			return y.kind === "cast" && x.cast === y.cast && argsAlike()
		case "closedAt":
			return (
				y.kind === "closedAt" && x.relation === y.relation && x.field === y.field && argsAlike()
			)
		case "closedRow":
			return y.kind === "closedRow" && x.relation === y.relation && argsAlike()
		case "closedHas":
			return y.kind === "closedHas" && x.relation === y.relation && argsAlike()
		case "variant":
			return y.kind === "variant" && canonicalEquals(x.op, y.op) && argsAlike()
		case "call":
			return (
				y.kind === "call" &&
				x.function.definition === y.function.definition &&
				x.volatility === "immutable" &&
				argsAlike()
			)
		case "cases":
			return y.kind === "cases" && sameOrder(x.handles, y.handles) && argsAlike()
		case "value":
		case "domainCast":
		case "cond":
			return argsAlike()
	}
}

/** An expression with its arguments by label: what two constants are compared as, each argument by its own label. */
const shallow = (e: ScalarExpr): unknown => ({ ...e, args: e.args.map((a) => a.id) })

/** Whether the seed already applies the site's predicate. */
const pushed = (site: Site): boolean => {
	const present = seedConjuncts(site.rec)
	const form = site.form
	if (form.kind === "constant") {
		const { column, op } = form
		return present.some((e) => {
			const [l, r] = e.args
			if (
				e.kind !== "op" ||
				e.op !== op ||
				e.args.length !== 2 ||
				l === undefined ||
				r === undefined
			) {
				return false
			}
			return (
				l.kind === "column" &&
				seedColumn(site.rec, l.column) === column.name &&
				sameUnder((k) => k === "id" || k === "deps")(shallow(r), shallow(site.expr))
			)
		})
	}
	return present.some((p) => sameAtSeed(site.rec, form.column, site.expr, p))
}

/** Every site not yet pushed, over the reachable DAG. */
const openSites = (cx: RewriteCx, analyses: FinishedAnalyses): ReadonlyArray<Site> => {
	const out: Array<Site> = []
	for (const cell of cx.cells.order) {
		if (cx.cells.feedback.has(cell)) {
			continue
		}
		appendAll(
			out,
			sitesAt(cx, analyses, cell).filter((s) => !pushed(s))
		)
	}
	return out
}

/**
 * The seed pushdown's potential: the open sites. A push closes its site and every site its filters open, since it
 * carries the predicate into every recursion below (push), and changes no other site, since a filter over a seed adds
 * no consumer of another recursion. So each push lowers it by at least one, and its first value is at most the
 * conjuncts and constants times the recursion occurrences.
 */
export const seedPotential: Potential = (cx) =>
	cx.cells.order.some((cell) => !cx.cells.feedback.has(cell) && seedable(cx, cell))
		? measureOverFinished((analyses) => openSites(cx, analyses).length)
		: 0

/** The site's predicate over the recursion's current base. */
const seedPredicate = (cx: RewriteCx, site: Site): ScalarExpr => {
	const ed = cx.editor
	const base = site.rec.base
	const form = site.form
	if (form.kind === "constant") {
		return ed.expr({
			kind: "op",
			form: "fixed",
			op: form.op,
			args: [ed.column(base, form.column), site.expr],
			type: plainType("bool"),
			nonNull: "strict",
			volatility: "immutable"
		})
	}
	return ed.copyExpr(site.expr, (ref, e) => {
		const s = form.column(ref)
		if (s === undefined) {
			return undefined
		}
		return ed.expr({
			kind: "column",
			column: { node: base.id, name: s },
			args: [],
			type: e.type,
			nonNull: e.nonNull
		})
	})
}

/**
 * Places the site's predicate in its recursion's seed as a filter, and then the new filter's own open sites, each a
 * recursion inside that seed, the same way: one push carries the predicate down every recursion it reaches, so it
 * leaves no site it opened.
 */
const push = (cx: RewriteCx, site: Site): void => {
	const ed: DagEditor = cx.editor
	const rec = site.rec
	const baseCell = rec.base
	const base = baseCell.current
	const pred = seedPredicate(cx, site)
	const filter = ed.add({
		kind: "Filter",
		input: baseCell,
		pred,
		heading: base.heading,
		meta: DagEditor.subsetMeta(base.meta),
		loc: undefined
	})
	ed.set(site.recursive, { ...rec, base: filter, meta: DagEditor.subsetMeta(rec.meta) })
	cx.certify(
		certificate({
			rule: site.rule,
			inputs: [site.at.id, site.recursive.id],
			outputs: [site.recursive.id, filter.id],
			/** The proof reads the step and its feedback scan: which columns the step carries, and that it is linear. */
			premises: nodePremises([rec.step.id, rec.self.id]),
			context: "queryLocal",
			preservedHeading: rec.heading.map((c) => c.name),
			equality: site.form.kind === "constant" ? [site.form.op] : [],
			coercion: [],
			params: [...paramRefs([pred])]
		})
	)
	const now: RewriteCx = { ...cx, cells: ed.cellState() }
	if (!seedable(now, filter)) {
		return
	}
	for (const below of sitesAt(now, finishedAnalyses(ed), filter).filter((s) => !pushed(s))) {
		push(now, below)
	}
}

export const seedPushdown: Rule = {
	name: "graph.seedPushdown",
	at: (cell, cx) => {
		if (!seedable(cx, cell)) {
			return false
		}
		return overFinished((analyses) => {
			const site = sitesAt(cx, analyses, cell).find((s) => !pushed(s))
			if (site === undefined) {
				return false
			}
			push(cx, site)
			return true
		})
	}
}
