import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { postorder } from "@bjornpagen/grizzle-text/base/graph"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { TupleMap } from "@bjornpagen/grizzle-text/base/tuple-map"
import { outerOf } from "#compiler/analysis/physical/rules.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { NodeId, VarId } from "#compiler/core/ids.ts"
import { deliversEveryRowRead, eachHeldOnce } from "#compiler/ir/delivered.ts"
import { exprClosure, type ScalarExpr } from "#compiler/ir/expr.ts"
import {
	inputsOf,
	type NodeOf,
	type Occurrence,
	type RelNode,
	regionLocals,
	regionVarClasses,
	type VarDecl
} from "#compiler/ir/rel.ts"
import { baseOf, type Carrier, equalityIsIdentity, type ScalarType } from "#compiler/ir/scalar.ts"
import {
	type AmongRows,
	type ColumnEqualities,
	type ColumnValue,
	columnIn,
	type CteHolding,
	type CteTable,
	type InputSource,
	type Env,
	equalitiesOver,
	equalTo,
	extendEnv,
	factSetCore,
	headingFacts,
	heldCtes,
	heldEnv,
	heldUnder,
	holdsInside,
	keptOf,
	type LowerContext,
	namedMap,
	type NodeLowerer,
	noRestriction,
	restrictedBy,
	type RestrictedColumn,
	restrictedEnv,
	withLeading
} from "#compiler/lower/conservative/context.ts"
import { lowerExpr } from "#compiler/lower/conservative/expr/index.ts"
import {
	chainReads,
	regionEvaluations,
	noRowSites,
	type PlacedOccurrence,
	placementReads,
	regionParts,
	type RowSite,
	type RowSites
} from "#compiler/lower/conservative/match-region/index.ts"
import { fencedRead, headingRead } from "#compiler/lower/conservative/step/index.ts"
import {
	type ChainStep,
	type CorrelatedSite,
	computedApart,
	correlatedSites,
	heldSet,
	chainPrefix
} from "#compiler/lower/optimize/cte-policy/index.ts"
import { pushedInto } from "#compiler/lower/shapes/share/keyed.ts"
import { readAtKeys } from "#compiler/lower/shapes/share/keys.ts"
import type { ShapeFacts } from "#compiler/lower/shapes/share/physical.ts"
import {
	type ChainSite,
	chainBound,
	chainSites,
	regionChain,
	sitesAtRows
} from "#compiler/lower/shapes/share/sites.ts"
import { type NativeOp, nativeOp, operandCarriers } from "#compiler/scalar/compute/registry.ts"
import { hasCapability } from "#compiler/scalar/registry.ts"
import {
	type Among,
	type Expr,
	type FromItem,
	type FromSource,
	type OperandBody,
	type OperandSelect,
	type Select,
	type SelectCore,
	sourceAs
} from "#compiler/sql/ast.ts"
import {
	amongColumnsMapped,
	col,
	core,
	cteRefAs,
	definedCte,
	definedRefAs,
	derived,
	distinctCore,
	keyedRead,
	lit,
	nestedConjuncts,
	operandSelect,
	select,
	target,
	targetAs
} from "#compiler/sql/build.ts"
import { withAmong } from "#compiler/sql/identity.ts"
import { namedQuery } from "#compiler/sql/naming.ts"
import { holdsSubquery, simpleColumns } from "#compiler/sql/pull-up.ts"
import {
	type AstHooks,
	identityHooks,
	inertVisitor,
	Transform,
	transformExpr,
	visitExpr,
	visitSelect
} from "#compiler/sql/transform.ts"

/** The relation aliases a query fragment reads through column references, at any depth. */
const aliasesRead = (body: OperandBody, within: ReadonlySet<string>): ReadonlySet<string> => {
	const out = new Set<string>()
	visitSelect(operandSelect(body), {
		...inertVisitor,
		expr: (e) => {
			if (e.kind === "column" && e.table !== undefined && within.has(e.table)) {
				out.add(e.table)
			}
		}
	})
	return out
}

const exprReads = (e: Expr, within: ReadonlySet<string>): ReadonlySet<string> =>
	aliasesRead(core([target(e)], [], []), within)

const itemReads = (item: FromItem, within: ReadonlySet<string>): ReadonlySet<string> =>
	aliasesRead(core([target(lit.bool(true))], [item], []), within)

/** A SQL conjunction's terms, nested conjunctions flattened. */
const sqlConjuncts = (e: Expr): ReadonlyArray<Expr> =>
	e.kind === "and" ? e.args.flatMap(sqlConjuncts) : [e]

interface RegionColumn {
	readonly alias: string
	readonly column: string
}

/**
 * One condition term: what it reads of the region, and what a plain equality of a region column states.
 *
 * `alias.column = <value read from no occurrence>`: the column is fixed from outside the region.
 *
 * `a.x = b.y` between two occurrences: each column is determined once the other occurrence is chained.
 */
type Term = { readonly expr: Expr; readonly reads: ReadonlySet<string> } & (
	| { readonly kind: "other" }
	| { readonly kind: "fixes"; readonly fixes: RegionColumn }
	| { readonly kind: "links"; readonly links: readonly [RegionColumn, RegionColumn] }
)

const termOf = (expr: Expr, within: ReadonlySet<string>): Term => {
	const reads = exprReads(expr, within)
	if (expr.kind !== "binary" || expr.op !== "=" || expr.schema !== undefined) {
		return { expr, reads, kind: "other" }
	}
	const sides = [expr.left, expr.right]
	const regionColumn = (e: Expr) =>
		e.kind === "column" && e.table !== undefined && within.has(e.table)
			? { alias: e.table, column: e.column }
			: undefined
	const [l, r] = sides.map(regionColumn)
	if (l !== undefined && r !== undefined) {
		return l.alias === r.alias
			? { expr, reads, kind: "other" }
			: { expr, reads, kind: "links", links: [l, r] }
	}
	if (l !== undefined && exprReads(expr.right, within).size === 0) {
		return { expr, reads, kind: "fixes", fixes: l }
	}
	if (r !== undefined && exprReads(expr.left, within).size === 0) {
		return { expr, reads, kind: "fixes", fixes: r }
	}
	return { expr, reads, kind: "other" }
}

const subset = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
	[...a].every((x) => b.has(x))

/**
 * One occurrence still to chain: the region aliases its derived table reads, and its SQL column names back to its
 * source's heading names.
 */
interface Pending {
	readonly placed: PlacedOccurrence
	readonly reads: ReadonlySet<string>
	readonly names: ReadonlyMap<string, FieldName>
}

const pendingOf = (o: PlacedOccurrence, within: ReadonlySet<string>): Pending => {
	const heading = new Map<string, FieldName>(
		o.occurrence.source.heading.map((c) => [c.name, c.name])
	)
	const names = new Map<string, FieldName>()
	for (const [name, e] of o.map) {
		const column = heading.get(name)
		if (e.kind === "column" && e.table === o.alias && column !== undefined) {
			names.set(e.column, column)
		}
	}
	return { placed: o, reads: itemReads(o.item, within), names }
}

/** A region's occurrences in chain order: the first, then each later one. */
interface Chain {
	readonly start: PlacedOccurrence
	readonly rest: ReadonlyArray<PlacedOccurrence>
}

/**
 * The occurrences in chain order, by the header's evidence. They come in placement order (regionParts), in which every
 * occurrence follows what it reads, so the first one still pending reads only chained occurrences and is always ready.
 * Each choice reads the region's terms stated in the order so far (`termsIn`, RegionParts conditionsIn), the chained
 * occurrences then the pending ones, so a pending occurrence is joined to the chain at every variable a chained one
 * binds, where the terms stated once in placement order joined it only to its variables' first binders in placement.
 */
const chainOrder = (
	first: PlacedOccurrence,
	others: ReadonlyArray<PlacedOccurrence>,
	termsIn: (aliases: ReadonlyArray<string>) => ReadonlyArray<Term>,
	read: ReadonlyArray<RegionColumn>,
	facts: ShapeFacts,
	within: ReadonlySet<string>,
	once: (node: RelNode) => boolean
): Chain => {
	let terms = termsIn([first, ...others].map((o) => o.alias))
	const fixed = (o: PlacedOccurrence): ReadonlySet<string> =>
		new Set([
			...terms.flatMap((t) =>
				t.kind === "fixes" && t.fixes.alias === o.alias ? [t.fixes.column] : []
			),
			...read.flatMap((c) => (c.alias === o.alias ? [c.column] : []))
		])
	const determined = (o: PlacedOccurrence, chained: ReadonlySet<string>): ReadonlySet<string> => {
		const out = new Set(fixed(o))
		for (const t of terms) {
			if (t.kind !== "links") {
				continue
			}
			const [a, b] = t.links
			if (a.alias === o.alias && chained.has(b.alias)) {
				out.add(a.column)
			}
			if (b.alias === o.alias && chained.has(a.alias)) {
				out.add(b.column)
			}
		}
		return out
	}
	/** 0: at most one row per chained binding; 1: a column fixed from outside; 2: neither. */
	const tier = (p: Pending, chained: ReadonlySet<string>): 0 | 1 | 2 => {
		const columns = [...determined(p.placed, chained)].flatMap((c) => {
			const name = p.names.get(c)
			return name === undefined ? [] : [name]
		})
		if (columns.length > 0 && facts.keyedBy(p.placed.occurrence.source, columns) !== undefined) {
			return 0
		}
		return fixed(p.placed).size > 0 ? 1 : 2
	}
	const joined = (p: Pending, chained: ReadonlySet<string>): boolean =>
		terms.some((t) => t.reads.has(p.placed.alias) && [...t.reads].some((a) => chained.has(a)))
	const chained = new Set<string>()
	const order: Array<string> = []
	/**
	 * The chain's start by rank: an occurrence of at most one row; else one the statement derives once (`once`, a CTE),
	 * which no index reads, so it stands outside every loop and each later occurrence is reached through what it binds;
	 * else by tier.
	 */
	const startRank = (p: Pending): 0 | 1 | 2 | 3 => {
		const t = tier(p, chained)
		return t === 0 ? 0 : once(p.placed.occurrence.source) ? 1 : t === 1 ? 2 : 3
	}
	/** The earliest candidate of the lowest rank: the start's (startRank) while nothing is chained, the tier after. */
	const rank = (p: Pending): number => (chained.size === 0 ? startRank(p) : tier(p, chained))
	const best = (candidate: Pending, more: ReadonlyArray<Pending>): Pending =>
		more.reduce((acc, p) => (rank(p) < rank(acc) ? p : acc), candidate)
	let pending: ReadonlyArray<Pending> = others.map((o) => pendingOf(o, within))
	/**
	 * The next occurrence chained, of the pending `head` and `tail`: the best ready one joined to the chain, else the
	 * best ready one.
	 */
	const take = (head: Pending, tail: ReadonlyArray<Pending>): PlacedOccurrence => {
		const ready = tail.filter((p) => subset(p.reads, chained))
		const [connected, ...more] = [head, ...ready].filter((p) => joined(p, chained))
		const next = connected === undefined ? best(head, ready) : best(connected, more)
		chained.add(next.placed.alias)
		order.push(next.placed.alias)
		pending = [head, ...tail].filter((p) => p !== next)
		terms = termsIn([...order, ...pending.map((p) => p.placed.alias)])
		return next.placed
	}
	const start = take(pendingOf(first, within), pending)
	const rest: Array<PlacedOccurrence> = []
	for (let [head, ...tail] = pending; head !== undefined; [head, ...tail] = pending) {
		rest.push(take(head, tail))
	}
	return { start, rest }
}

/** The carriers whose equality is the equality of their B-tree order. */
const orderedCarriers: ReadonlySet<Carrier> = new Set<Carrier>([
	"int2",
	"int4",
	"int8",
	"numeric",
	"float4",
	"float8",
	"money",
	"uuid",
	"text",
	"sha256",
	"code"
])

const orderFns: ReadonlySet<string> = new Set(["lt", "le", "gt", "ge"])

/** The equality, whose conjunct fixes the variable it compares. */
const equalityFns: ReadonlySet<string> = new Set(["eq"])

/**
 * The expression kinds a copied bound may read: the variable's column, and parameters and literals through operators
 * and casts.
 */
const valueKinds: ReadonlySet<string> = new Set([
	"column",
	"param",
	"literal",
	"op",
	"cast",
	"domainCast"
])

/** A conjunct of a region's reader comparing one of its variables, `v`, by the native operator `op`. */
interface ReaderComparison {
	readonly conjunct: ScalarExpr
	readonly op: NativeOp
	readonly v: VarDecl
}

/**
 * The conjuncts the read `env` lowers the region for keeps its rows at (context.ts Kept), its reader's, a filter's, each
 * of which compares one variable of the region by `fns` with a value read from no relation, a parameter or a literal
 * through operators and casts, with that variable; none where the region is lowered for no one read alone.
 */
const readerComparisons = (
	node: NodeOf<"MatchRegion">,
	env: Env,
	fns: ReadonlySet<string>
): ReadonlyArray<ReaderComparison> =>
	keptOf(env, node).flatMap((e) => {
		const fn = e.kind === "op" ? nativeOp(e.op) : undefined
		if (e.kind !== "op" || fn === undefined || !fns.has(fn.fn) || e.args.length !== 2) {
			return []
		}
		const closure = exprClosure([e])
		if (!closure.every((x) => valueKinds.has(x.kind))) {
			return []
		}
		const [ref, ...more] = closure.flatMap((x) => (x.kind === "column" ? [x.column] : []))
		if (ref === undefined || more.length > 0 || ref.node !== node.id) {
			return []
		}
		if (!e.args.some((a) => a.kind === "column")) {
			return []
		}
		const v = node.vars.find((x) => x.name === ref.name)
		return v === undefined ? [] : [{ conjunct: e, op: fn, v }]
	})

/** The region columns bound to `v`. */
const columnsOf = (v: VarDecl, parts: ReturnType<typeof regionParts>): ReadonlyArray<Expr> =>
	parts.occurrences.flatMap((o) =>
		o.occurrence.bindings.flatMap((b) => {
			const column = b.var === v ? o.map.get(b.column) : undefined
			return column === undefined ? [] : [column]
		})
	)

/**
 * The region columns the read `env` lowers it for fixes (`readerComparisons`): each column bound to a variable its
 * reader equates with a value read from no relation, which the chain may start at as at a column the region's own
 * conditions fix (chainOrder).
 */
const readerFixed = (
	node: NodeOf<"MatchRegion">,
	env: Env,
	parts: ReturnType<typeof regionParts>,
	within: ReadonlySet<string>
): ReadonlyArray<RegionColumn> =>
	readerComparisons(node, env, equalityFns).flatMap(({ v }) =>
		columnsOf(v, parts).flatMap((c) =>
			c.kind === "column" && c.table !== undefined && within.has(c.table)
				? [{ alias: c.table, column: c.column }]
				: []
		)
	)

/**
 * The copies of the bounds the read `env` lowers the region for places on a variable several columns bind
 * (`readerComparisons`), each on one further column (see the head of this file); none where the region is lowered for
 * no one read alone.
 *
 * The variable is one side of the comparison, the other side reads no relation.
 */
const impliedBounds = (
	node: NodeOf<"MatchRegion">,
	cx: LowerContext,
	env: Env,
	parts: ReturnType<typeof regionParts>
): ReadonlyArray<Expr> => {
	const out: Array<Expr> = []
	for (const { conjunct: e, op, v } of readerComparisons(node, env, orderFns)) {
		const carrier = baseOf(v.type).carrier
		if (!orderedCarriers.has(carrier) || operandCarriers(op.operands).some((a) => a !== carrier)) {
			continue
		}
		const value = parts.columns.find((c) => c.column.name === v.name)?.value
		for (const column of columnsOf(v, parts).filter((c) => c !== value)) {
			out.push(lowerExpr(cx, e, extendEnv(env, [[node.id, new Map([[v.name, column]])]])))
		}
	}
	return out
}

/**
 * The optimized MatchRegion: one flat FROM list in its join order, its conditions in WHERE.
 *
 * R01 fuses a rule's matches into one region. The order of its FROM is the order its statement is planned in: the
 * binding pass carries it as written (sql/bind.ts), each occurrence a later one is bound by read as a probe of it, and
 * nests the level so no join problem PostgreSQL plans holds more than join_collapse_limit's eight items. So the order
 * is the region's to choose, from structural evidence, the same for every execution and never from data
 * (`chainOrder`):
 *
 * - It starts at the occurrence the evidence makes most selective: one whose columns fixed by values from outside the
 *   region (constants, parameters, outer correlations) determine a physical key of its source, so it delivers at most
 *   one row; else one its statement derives once (a CTE, lower/optimize/cte-policy), which no index reads;
 *   else one with any fixed column; else the first placed. A column is fixed by a condition of the region, or by the
 *   reader the region is lowered for, a filter (context.ts Kept), that equates the variable bound to it with a value
 *   read from no relation: the parameter a rule's probe holds its row at reaches PostgreSQL there, and a chain that
 *   started elsewhere would plan its first subproblem, every relation it holds, before the parameter met any of them.
 *   An occurrence that reads another (LATERAL) never starts.
 * - It continues with an occurrence a condition joins to those already chained, preferring one whose fixed columns and
 *   columns equated to chained ones determine a key (no fan-out), then one with a fixed column, then the first placed,
 *   and only when none is joined, one the query itself leaves unconnected. A LATERAL occurrence follows everything it
 *   reads.
 * - A region a value fixed where it is evaluated binds, or that reads a held set (cte-policy heldSet), is read along
 *   its chain instead (heldChain, chainedSelect), each stored relation it binds on a declared-key prefix fenced at the
 *   values of the steps before it; this order is the rest's.
 *
 * Its conditions are stated in that order (RegionParts conditionsIn), so each occurrence is equated with the ones
 * before it at every variable a chained one binds. The order changes no row: the oracle compares it with the
 * conservative form, its FROM in placement order.
 *
 * Bounds implied across the region's joins, so an index can serve every source a range reaches. A region's reader
 * may bound a variable that several occurrences bind, `v >= $1` for a variable bound to both `work.key` and
 * `wanted.key`. The variable takes its value from the first column bound to it, so PostgreSQL sees the bound on that
 * column alone: it propagates equalities through a join, never ranges, and the other source is read from the start of
 * its index (a merge join) or in full, its cost the relation's size. So when the region is lowered for one read whose
 * reader is a filter (context.ts Kept), each of the filter's conjuncts that compares one such variable with an order
 * operator against a value read from no relation is also written on every other column bound to that variable. An
 * equality of an ordered carrier is its B-tree order's equality, so each copy holds exactly where the reader's conjunct
 * holds, and the copy is a comparison of the same type, total like the conjunct it copies: the region keeps every
 * binding its reader keeps, and that read alone reads this lowering of it. A body several reads read, a CTE of a class
 * of copies, is lowered for none of them (context.ts sharedEnv), so it states no one reader's bound.
 */
export const regionLowerer =
	(facts: ShapeFacts, once: (node: RelNode) => boolean): NodeLowerer<"MatchRegion"> =>
	(node, cx, env) => {
		const sites = correlatedSites(node)
		const holding = cx.openCtes<RelNode>()
		return withLeading(regionSelect(facts, once, node, cx, env, sites, holding), heldCtes(holding))
	}

/**
 * A region's SELECT (regionLowerer), each union or fold it reads at its own restriction where the walk stopped above it
 * (`heldSources`) and its correlated sites at their rows' values (`atSites`), each node they reach at several reads
 * held once in `holding`, which the region's query leads its WITH with.
 */
const regionSelect = (
	facts: ShapeFacts,
	once: (node: RelNode) => boolean,
	node: NodeOf<"MatchRegion">,
	cx: LowerContext,
	env: Env,
	sites: ReadonlyArray<CorrelatedSite>,
	holding: CteHolding<RelNode>
): Select => {
	/** The restriction the region holds (context.ts restrictsInside), read where `restrictedParts` places it. */
	const restriction = env.restricted.get(node) ?? noRestriction
	const restricted = restriction.map((e) => e.column)
	/**
	 * The region's chain (share/sites.ts regionChain, the one decision its key analysis and its access read too) and its
	 * row sites (share/sites.ts chainSites), each read at its row's values (heldChain).
	 */
	const chain = regionChain(node, restricted, sites)
	const rowSites = chain === undefined ? [] : chainSites(node, chain, restricted)
	const plan =
		chain === undefined
			? undefined
			: heldChain(cx, env, node, chain, chainBound(node, restricted, sites), rowSites, holding)
	const own = heldSources(cx, node, env, restriction, holding)
	const scope = atSites(cx, own, sites, holding)
	/**
	 * The region's form, decided before its parts are placed: along its chain (chainedSelect), whose steps are its
	 * occurrences alone, where no call's evaluation stands among its FROM items (match-region regionEvaluations), each
	 * step read as the chain reads it, a fenced row site at its rows' values and a key set's step at its key set; else as
	 * its parts place it, each row site still read fenced at its rows' values, never from a set the statement computes at
	 * its other reads' keys (share/keys.ts rowReading), and no key set, which only the chain defines.
	 */
	const evaluating = regionEvaluations(cx, node, scope)
	const chainPlan = evaluating.size === 0 ? plan : undefined
	const lowered = regionParts(
		node,
		cx,
		scope,
		evaluating,
		plan === undefined
			? placementReads
			: chainReads(
					chainPlan === undefined
						? siteReads(cx, rowSites, restriction)
						: new Map([
								...siteReads(
									cx,
									rowSites.filter(
										(site) =>
											chainPlan.rest.find((s) => s.occurrence === site.occurrence)?.read ===
											"fenced"
									),
									restriction
								),
								...chainPlan.rest.flatMap((s) =>
									s.read === "keyset" || s.read === "once" ? [[s.occurrence, s.site] as const] : []
								)
							])
				)
	)
	/** The region at the restriction it holds and the bounds its reader implies (`restrictedParts`). */
	const chained =
		chainPlan === undefined ? undefined : chainedParts(partsOf(lowered.occurrences), chainPlan)
	const parts = restrictedParts(
		cx,
		node,
		own,
		lowered,
		chained === undefined ? lowered.occurrences : chained.map((c) => c.part)
	)
	if (chained !== undefined) {
		const targets = parts.targetsIn(chained.map((c) => c.part.alias))
		return chainedSelect(cx, parts, chained, (from, where, among, rename) =>
			select(
				withAmong(
					cx.setOf(
						node,
						mapNonEmpty(targets, (t) => ({ ...t, expr: rename(t.expr) })),
						from,
						where
					),
					among
				)
			)
		)
	}
	const [first, ...others] = parts.occurrences
	if (first === undefined || !isNonEmpty(others) || evaluating.size > 0) {
		return select(
			withAmong(cx.setOf(node, parts.targets, parts.from, parts.conditions), parts.among)
		)
	}
	const within = new Set(parts.occurrences.map((o) => o.alias))
	const termsIn = (aliases: ReadonlyArray<string>): ReadonlyArray<Term> =>
		parts
			.conditionsIn(aliases)
			.flatMap(sqlConjuncts)
			.map((e) => termOf(e, within))
	const { start, rest } = chainOrder(
		first,
		others,
		termsIn,
		readerFixed(node, env, lowered, within),
		facts,
		within,
		once
	)
	const steps = [start, ...rest]
	return select(
		withAmong(
			cx.setOf(
				node,
				parts.targets,
				steps.map((o) => o.item),
				termsIn(steps.map((o) => o.alias)).map((t) => t.expr)
			),
			parts.among
		)
	)
}

/**
 * `env` with each union or fold a restricted region reads (share/keys.ts readAtKeys) that the restriction walk which
 * restricted the region stopped above, read at the region's own values (share/keys.ts restrictionWalk): that walk
 * reaches a node only where it reaches every read of it under its root, and one read elsewhere under the root, outside
 * the region, it left whole. Walked again from the region (share/keyed.ts pushedInto), it counts the region's reads
 * alone, so where it reaches the source, at a value of the restriction, the source and each node under it the walk
 * reaches there are lowered at their values in the region's own scope, a node the region reads twice held once, and the
 * region states none of them at that occurrence (`restrictedParts`, context.ts heldUnder); a source another occurrence
 * reads at no value of the restriction stays as it is. The judge of a containment into a recursion's rules
 * (rule-whole.test.ts) read its roots rule at the expressions' keys over every document's roots, which the walk's base
 * read again at the unit's document.
 */
const heldSources = (
	cx: LowerContext,
	node: NodeOf<"MatchRegion">,
	env: Env,
	restriction: ColumnEqualities,
	holding: CteHolding<RelNode>
): Env => {
	if (!isNonEmpty(restriction)) {
		return env
	}
	const walked = pushedInto(cx, node, restriction, "held", holding)
	const own = new Set(
		node.occurrences.flatMap((o) =>
			readAtKeys(o.source) &&
			!env.restricted.has(o.source) &&
			isNonEmpty(walked.restricted.get(o.source) ?? noRestriction)
				? postorder<RelNode>([o.source], inputsOf)
				: []
		)
	)
	const ownOf = <T>(placed: ReadonlyMap<RelNode, T>): ReadonlyMap<RelNode, T> =>
		new Map([...placed].filter(([n]) => own.has(n) && !env.restricted.has(n)))
	return heldEnv(restrictedEnv(env, ownOf(walked.restricted)), ownOf(walked.held))
}

/**
 * `env` with each correlated site of a region (cte-policy correlatedSites) read at the values its correlation fixes for
 * the outer row the region is evaluated for: the site holds them where its lowering places a restriction inside it
 * (context.ts restrictsInside, a fold's below its aggregate, a union's in each arm), and every node under it the
 * restriction reaches (share/keyed.ts pushedInto) is lowered there at them, never as the statement's CTE, and each node
 * the walk holds is held once in the region's query (`held`, context.ts heldEnv). A source read at several occurrences
 * of a region is held once by the row site whose walk reaches it (share/keys.ts rowReading), as a judge's whole rule
 * over two reads of a union reads each of its rules once.
 */
const atSites = (
	cx: LowerContext,
	env: Env,
	sites: ReadonlyArray<CorrelatedSite>,
	held: CteHolding<RelNode>
): Env => {
	const placed = sites.map((site) => {
		const equalities = site.restriction.map((r) => ({
			column: r.column,
			value: equalTo(lowerExpr(cx, r.expr, env))
		}))
		return {
			site,
			equalities,
			walked: pushedInto(cx, site.source, equalities, "held", held)
		}
	})
	return heldEnv(
		restrictedEnv(
			env,
			new Map(
				placed.flatMap(({ site, equalities, walked }) => [
					[site.source, holdsInside(site.source, equalities) ? equalities : noRestriction] as const,
					...walked.restricted
				])
			)
		),
		new Map(placed.flatMap((p) => [...p.walked.held]))
	)
}

/**
 * How a step of a region's chain after its lead is read (`heldChain`): `fenced`, a LATERAL derived table read at the
 * values the steps before it bind, `LATERAL (SELECT ... FROM <it> WHERE <its terms> OFFSET 0)`, a fence PostgreSQL
 * neither pulls up nor reorders, so each of its scans is a seek at those values whatever PostgreSQL estimates; `free`,
 * where it stands, joined by its terms to what the region reads before it; `keyset`, a source computed apart read at
 * the key set of the rows before it (KeySet): the DISTINCT of the values they bind its columns and its correlation at,
 * a MATERIALIZED CTE of the region's query over the rows before it, themselves its CTE, the source derived LATERAL once
 * per key and joined to those rows free; `once`, a step whose every key a key set would hold the region's restriction
 * fixes at one value for each evaluation (`keyedApart`), its row site, the source read at the restriction's values
 * alone, derived once for the evaluation and joined to the rows before it free, with no key set: a key set of such keys
 * holds one key, a CTE, an Aggregate and a DISTINCT over every row the site reads, its site reading none of its columns.
 * A `keyset` or a `once` step's rows are its row site's (`site`).
 */
type StepRead =
	| { readonly read: "fenced" | "free" }
	| ({ readonly read: "keyset"; readonly keySet: KeySet } & HeldSite)
	| ({ readonly read: "once" } & HeldSite)

/**
 * What a `keyset` or a `once` step reads (StepRead): its row site, and the CTEs of the region's query (`holding`) the
 * rows before it are held in as a MATERIALIZED CTE (chainedSelect), beside its key set's CTE or its `once` site's.
 */
interface HeldSite {
	readonly site: RowSite
	readonly holding: CteTable<RelNode>
}

/**
 * A region's chain as it is printed (`chainedSelect`): its lead, the chain's first occurrence, where it stands, and the
 * steps after it in chain order (cte-policy chainSteps), each with how it is read; every occurrence of the region one.
 */
interface HeldChain {
	readonly lead: ChainStep
	readonly rest: ReadonlyArray<ChainStep & StepRead>
}

/**
 * A key of a `keyset` step's key set (KeySet): a variable class, read at the column of the first occurrence before the
 * step that binds it, and what of the step it keys: `bound`, the column of its source it binds; `correlated`, the rows
 * of the region its source's correlation reads of the class (`correlationOf`), of `type`, which the step's source binds
 * no column of, so the step's rows carry the key and join the rows before it at it.
 */
type KeyBinding = {
	readonly occurrence: Occurrence
	readonly column: FieldName
	readonly class: VarId
} & (
	| { readonly kind: "bound"; readonly bound: FieldName }
	| { readonly kind: "correlated"; readonly type: ScalarType }
)

/**
 * The key set a `keyset` step is read at (StepRead), derived once for each key: its CTE's name, among the CTEs of the
 * region's query (HeldSite `holding`); and each of its keys (KeyBinding) and the CTE's column it is read at, `as`, under
 * which its row site (HeldSite `site`, the source derived LATERAL once per key of the CTE) carries a correlated key too.
 */
interface KeySet {
	readonly name: string
	readonly keys: NonEmptyReadonlyArray<KeyBinding & { readonly as: string }>
}

/**
 * Each row of a region but `o`'s source by its node, each column of it bound to a variable by its name: the region's
 * own, its variables, and each other occurrence's source read by that occurrence alone, its bindings; the rows `o`'s
 * source's correlation may read of the region at a variable's value.
 */
const regionRows = (
	region: NodeOf<"MatchRegion">,
	o: Occurrence
): ReadonlyMap<NodeId, ReadonlyMap<string, VarDecl>> =>
	new Map([
		[region.id, new Map(region.vars.map((v) => [v.name, v] as const))] as const,
		...region.occurrences
			.filter((q) => q !== o && region.occurrences.every((r) => r === q || r.source !== q.source))
			.map(
				(q) => [q.source.id, new Map(q.bindings.map((b) => [b.column, b.var] as const))] as const
			)
	])

/**
 * The variable each read `o`'s source's correlation makes of a row of the region (outerOf, regionLocals) reads, at its
 * row's column (`regionRows`): undefined for a column no variable is bound to, whose value is each row's own.
 */
const correlationOf = (
	region: NodeOf<"MatchRegion">,
	o: Occurrence
): ReadonlyArray<VarDecl | undefined> => {
	const local = regionLocals(region)
	const rows = regionRows(region, o)
	return outerOf(o.source).flatMap((c) =>
		local.has(c.node) ? [rows.get(c.node)?.get(c.column)] : []
	)
}

/**
 * Whether a class of `type` keys a key set: its equality is identity (ir/scalar.ts equalityIsIdentity) and stated
 * (`equality`), so the key set's DISTINCT holds each value once and the rows the step derives at it join exactly the
 * rows before it that hold it.
 */
const keyable = (type: ScalarType): boolean =>
	equalityIsIdentity(type) && hasCapability(type, "equality")

/**
 * The keys of `o`'s source a key set over `keys` binds (KeySet), each at the first occurrence of `before` that binds
 * its class, at that occurrence's column: `bound`, each binding at one of `keys`; `correlated`, each other class its
 * correlation reads of the region's rows (`correlationOf`) whose type keys a set (`keyable`).
 */
const keyBindings = (
	region: NodeOf<"MatchRegion">,
	o: Occurrence,
	keys: ReadonlyArray<FieldName>,
	before: ReadonlyArray<Occurrence>
): ReadonlyArray<KeyBinding> => {
	const classOf = regionVarClasses(region)
	/** The first column of `before` binding a class, at its occurrence, none where none binds it. */
	const at = (c: VarId) =>
		before
			.flatMap((p) =>
				p.bindings.flatMap((q) =>
					classOf(q.var) === c ? [{ occurrence: p, column: q.column, class: c }] : []
				)
			)
			.slice(0, 1)
	const bound = o.bindings.flatMap((b) =>
		keys.includes(b.column)
			? at(classOf(b.var)).map((k) => ({ ...k, kind: "bound" as const, bound: b.column }))
			: []
	)
	const correlated = new Map(
		correlationOf(region, o).flatMap((v) =>
			v === undefined || bound.some((k) => k.class === classOf(v)) || !keyable(v.type)
				? []
				: at(classOf(v)).map(
						(k) => [k.class, { ...k, kind: "correlated" as const, type: v.type }] as const
					)
		)
	)
	return [...bound, ...correlated.values()]
}

/**
 * The scope `o`'s source is read in at one key of `bindings` (KeySet), `at` the key's columns, one for each binding: the
 * region's scope with every row of the region in it (`regionRows`), its variables and each other occurrence's source,
 * held at the key's columns alone, each column whose variable class the key holds at that class's key column and none
 * other, so the source's correlation reads the key and the key set's LATERAL derivation reads no row before it, by
 * construction; undefined where the source's correlation reads a row of the region (`correlationOf`) at a column of no
 * class the key holds, whose rows are then each row's own, never one key's.
 * Lowered in the region's scope, a take per parent correlated to the closed relation the chain led with, bound at the
 * column its correlation reads, read the lead's row from inside the key set's derived table, which stands beside the
 * lead, an unbound name the printer refused (key-sets, rotating 0x9368d051); placed LATERAL instead, it would derive the
 * key set again for every row before it.
 */
const keyScope = (
	region: NodeOf<"MatchRegion">,
	o: Occurrence,
	bindings: ReadonlyArray<KeyBinding>
): ((scope: Env, at: ReadonlyArray<Expr>) => Env) | undefined => {
	const classOf = regionVarClasses(region)
	/** The key column of a variable's class, -1 where the key holds no column of it. */
	const keyOf = (v: VarDecl): number => bindings.findIndex((k) => k.class === classOf(v))
	return correlationOf(region, o).some((v) => v === undefined || keyOf(v) < 0)
		? undefined
		: (scope, at) =>
				extendEnv(
					scope,
					[...regionRows(region, o)].map(
						([node, columns]) =>
							[
								node,
								new Map(
									[...columns].flatMap(([name, v]) => {
										const j = keyOf(v)
										return j < 0
											? []
											: [[name, defined(at[j], "a key column for each binding")] as const]
									})
								)
							] as const
					)
				)
}

/**
 * How a region's chain reads each step (HeldChain): the first where it stands; a held set (cte-policy heldSet), whose
 * rows no index reads, a source its statement computes once at its key set (LowerContext computedAt, its key set's
 * columns: a share it holds at keys, or a union or a fold in place at its key set), and a source computed apart its
 * statement computes once whole, each where no restriction walked into it reads it at values instead, read free, never
 * inside a fence, where read per row it would be scanned or derived again for each; a share of every row that is no
 * computation apart (a join, a projection, a filter of stored relations) read per row at the values the steps before it
 * bind, so its whole is derived for no reader that binds it; a source computed apart (cte-policy computedApart) free
 * where the restriction the region's reader walks into it (`env`'s) already holds every column the steps before it bind
 * of it, its key set the walk's; else, where those hold one key for each evaluation of the region (fixed once for it,
 * or bound by a step of rank `key`, one row), in place at that one key, fenced; every other step fenced at the values
 * the steps before it bind. A step so read at the values of the rows before it, fenced or a held set read where it
 * stands, whose evaluation may read a row it does not deliver at rows that may repeat its key (`atRowsBefore`), a
 * source computed apart among them, is read at the key set of the rows before it instead (`keyset`), the values they
 * bind its columns and its correlation at, each distinct key derived once: d evaluations and a DISTINCT over the n rows
 * before it, where a Memoize between them evaluated it d times and probed its cache n times; at rows holding each key
 * once a key set would read them again for nothing, so such a step is read per row. A step whose correlation reads the rows before it
 * (`correlationOf`) is keyed at what it reads of them too, its rows joined back to them there: a rule's take of one row
 * bound at a relation parameter's rows (take-probe's `bind`), its correlation each row's parent, reads each parent's
 * entries once at the key set of the parents, where it was judged one key an evaluation, fenced in place, and read
 * under a Memoize. qti-pie's ItemSessionControl, read per session under metis's sitting, reads the attempts in force at
 * the place of the member its session's item is, a union and a fold the restriction reaching the session carries at the
 * package alone: at the key set of the members its chain reads, never every member of the test. A row site of the chain
 * (`sites`, share/sites.ts chainSites, the one decision the key analysis reads too) of a region a restriction walked
 * into, or of one evaluated per outer row (cte-policy evaluatedPerRow), is read at its rows' values, fenced or at its
 * key set, never from a set its statement computes once: the key analysis computes that set at its other reads' keys
 * alone (share/keys.ts rowReading), so read there the site would find none of its own rows, and joined at each
 * evaluation it is scanned whole. A region an occurrence of which the chain binds on no declared-key prefix has none:
 * it is printed as its parts place it (match-region regionParts), its join PostgreSQL's, where the chain's steps fenced
 * beside that occurrence read no fewer rows at any size held-drives reaches (a call of sixty-four sittings, the
 * feedback beside the share sought per row either way).
 */
const heldChain = (
	cx: LowerContext,
	env: Env,
	region: NodeOf<"MatchRegion">,
	steps: ReadonlyArray<ChainStep>,
	fixed: ReadonlyArray<string>,
	sites: ReadonlyArray<ChainSite>,
	holding: CteHolding<RelNode>
): HeldChain | undefined => {
	const [lead, ...rest] = steps
	if (lead === undefined || steps.length < region.occurrences.length) {
		return undefined
	}
	const restriction = env.restricted.get(region) ?? noRestriction
	/**
	 * Whether a step is a row site (share/sites.ts chainSites) of a region a restriction walked into (`env`'s) or of one
	 * evaluated per outer row (cte-policy evaluatedPerRow), the reads the key analysis leaves out of a source's key set
	 * (share/keys.ts rowReading), each read at its rows' values, never from a set the statement computes once at its
	 * other reads' keys alone; a site of a region evaluated once that nothing walked into is one of the reads that key
	 * set serves, read there. Read free in a region evaluated per outer row, the set is joined again at each evaluation,
	 * a scan of every key's rows, no index reading it: probe-share's bulk population, each of 1,449 Budget rows written at
	 * once scanning the scopes of all 1,449 documents their seats deliver, 2,099,601 index searches.
	 */
	const atRows = sitesAtRows(region, env.restricted.has(region))
		? new Set(sites.map((site) => site.occurrence))
		: new Set<Occurrence>()
	const walkedSite = (s: ChainStep): boolean => atRows.has(s.occurrence)
	const classOf = regionVarClasses(region)
	/** The classes fixed once for each evaluation of the region: its restriction's, its sites', the values it holds. */
	const once = new Set(
		fixed.flatMap((c) => region.vars.filter((v) => v.name === c).map((v) => classOf(v)))
	)
	/** The columns of a step's source the steps before it bind (its seek's, but for a code's or a literal's). */
	const bound = (step: ChainStep): ReadonlyArray<FieldName> =>
		step.occurrence.bindings.flatMap((b) => (step.at.includes(b.column) ? [b.column] : []))
	/**
	 * Whether a step's key holds one value for each evaluation of the region: each class its bound columns bind and its
	 * correlation reads of the region's rows (`correlationOf`) is fixed once for the evaluation, or one a step of rank
	 * `key` before it binds, which reads one row.
	 */
	const keyVars = (step: ChainStep): ReadonlyArray<VarDecl> => [
		...step.occurrence.bindings.flatMap((b) => (step.at.includes(b.column) ? [b.var] : [])),
		...correlationOf(region, step.occurrence).flatMap((v) => (v === undefined ? [] : [v]))
	]
	const oneKey = (step: ChainStep, before: ReadonlyArray<ChainStep>): boolean =>
		keyVars(step).every(
			(v) =>
				once.has(classOf(v)) ||
				before.some(
					(p) =>
						p.bound.rank === "key" &&
						p.occurrence.bindings.some((q) => classOf(q.var) === classOf(v))
				)
		)
	/** Whether the restriction walked into a step's source holds every column the steps before it bind of it. */
	const walked = (step: ChainStep): boolean => {
		const held = env.restricted.get(step.occurrence.source) ?? []
		return bound(step).every((c) => held.some((e) => e.column === c))
	}
	/**
	 * A step read at the key set of the rows before it over `keys` (its bound columns, or the prefix a stored step is
	 * read at once a value, cte-policy chainPrefix) and the classes its correlation reads of them, each key derived
	 * once: where its source reads the rows before it at the key alone (`keyScope`); else as it is read where it stands
	 * (`otherwise`, fenced, read per row at the values the steps before it bind, or a held set read free), a source whose
	 * correlation reads a row of the region at a column the key holds no class of being that row's own rows, never one
	 * key's, as is a step whose key set would hold no key, and one in a sub-link, which holds no WITH. Its keys are those
	 * of `keys` its row site reads (`keyedApart`): where the restriction fixes every one of them, and its correlation
	 * reads no row of the region, it is read `once` for each evaluation at the restriction's values, with no key set.
	 */
	const atKeySet = (
		s: ChainStep,
		before: ReadonlyArray<ChainStep>,
		keys: ReadonlyArray<FieldName>,
		otherwise: StepRead
	): StepRead => {
		const held = heldOf(region, s.occurrence, restriction)
		const apart = keyedApart(held, keys)
		const bindings = keyBindings(
			region,
			s.occurrence,
			apart,
			before.map((p) => p.occurrence)
		)
		const scope = keyScope(region, s.occurrence, bindings)
		if (holding.kind === "inSublink" || scope === undefined) {
			return otherwise
		}
		if (isNonEmpty(bindings)) {
			return {
				read: "keyset",
				holding: holding.table,
				...keySetOf(cx, s.occurrence, bindings, scope, held)
			}
		}
		return isNonEmpty(keys) && apart.length === 0
			? {
					read: "once",
					holding: holding.table,
					site: onceSite(cx, s.occurrence, held, scope, holding.table)
				}
			: otherwise
	}
	const local = regionLocals(region)
	/**
	 * Whether the rows before a step may repeat a value of its key (`keyVars`): the steps before it are not each held to
	 * one row by the classes fixed once for the evaluation, its key's, their constants of a value fixed there and the
	 * columns its correlation reads of them (ir/delivered.ts eachHeldOnce, as regionParts' rowsBefore judges them).
	 */
	const repeats = (s: ChainStep, before: ReadonlyArray<ChainStep>): boolean => {
		const read = outerOf(s.occurrence.source)
		return !eachHeldOnce(
			before.map((p) => p.occurrence),
			classOf,
			[...once, ...keyVars(s).map(classOf)],
			(p) => [
				...p.constants
					.filter((k) =>
						exprClosure([k.expr]).every((e) => e.kind !== "column" || !local.has(e.column.node))
					)
					.map((k) => k.column),
				...read.flatMap((c) => (c.node === p.source.id ? [c.column] : []))
			]
		)
	}
	/**
	 * Whether a step's source is a set held once and read whole where the step stands, joined to the rows before it
	 * with no read of theirs: one its statement computes once (LowerContext computedAt), or one another occurrence of
	 * the region reads too, held once in the region's query (`atSites`).
	 */
	const heldOnce = (s: ChainStep): boolean =>
		cx.computedAt(s.occurrence.source) !== undefined ||
		region.occurrences.some((q) => q !== s.occurrence && q.source === s.occurrence.source)
	/**
	 * A step read LATERAL at the values of the rows before it (fenced, or a held set those values restrict, read where
	 * it stands, derived there, never a set held once, `heldOnce`): at its key set where its evaluation may read a row it
	 * does not deliver (ir/delivered.ts deliversEveryRowRead) and those rows may repeat its key (`repeats`), so each
	 * key's rows are read once, d evaluations and a DISTINCT over the n rows before it where again for each row would
	 * read n; else `read`, and so in a region lowered inside a sub-link, which holds no WITH (`atKeySet`).
	 */
	const atRowsBefore = (
		s: ChainStep,
		before: ReadonlyArray<ChainStep>,
		keys: ReadonlyArray<FieldName>,
		read: StepRead
	): StepRead =>
		!heldOnce(s) && !deliversEveryRowRead(s.occurrence.source) && repeats(s, before)
			? atKeySet(s, before, keys, read)
			: read
	const readOf = (s: ChainStep, before: ReadonlyArray<ChainStep>): StepRead => {
		const source = s.occurrence.source
		const apart = computedApart(source)
		const prefix = prefixOf(s, before)
		const keys = prefix ?? bound(s)
		const fenced = (): StepRead => atRowsBefore(s, before, keys, { read: "fenced" })
		if (heldSet(source)) {
			return atRowsBefore(s, before, keys, { read: "free" })
		}
		if (env.restricted.has(source)) {
			return !apart
				? fenced()
				: walked(s)
					? { read: "free" }
					: oneKey(s, before)
						? { read: "fenced" }
						: fenced()
		}
		const computed = walkedSite(s) ? undefined : cx.computedAt(source)
		if (computed !== undefined && (computed.length > 0 || apart)) {
			return { read: "free" }
		}
		return !apart
			? prefix === undefined
				? fenced()
				: atKeySet(s, before, keys, { read: "fenced" })
			: oneKey(s, before)
				? { read: "fenced" }
				: fenced()
	}
	/** The prefix a stored step is read at once a value (cte-policy chainPrefix), its key set's columns. */
	const prefixOf = (
		s: ChainStep,
		before: ReadonlyArray<ChainStep>
	): ReadonlyArray<FieldName> | undefined => chainPrefix(region, before, s, (n) => cx.computedAt(n))
	return { lead, rest: rest.map((s, i) => ({ ...s, ...readOf(s, steps.slice(0, i + 1)) })) }
}

/**
 * The key set of a `keyset` step `o` (KeySet) at `bindings`, its keys (KeyBinding), each at the column of the first
 * step before it that binds its variable class, named a MATERIALIZED CTE of the region's query (its body the DISTINCT
 * of those columns over the rows before it, under PostgreSQL's equality, a key set the site reads at and never
 * delivers, chainedSelect), and its row site, the set of facts `s.*` and each correlated key `k.as` (context.ts
 * factSetCore) over `<the key set> AS k, LATERAL (<the source at k's columns and the restriction's values>) AS s`, the
 * source lowered at each key's values (`restrictedAt`), a union's arms and a fold's groups each at the key, derived
 * once for each key, in the scope of its key (`keyScope`): every row of the region its correlation reads is read at k,
 * so the site reads no row before it and stands beside them, never LATERAL to them; each column a bound key binds at
 * its key column, but one the restriction holds at one value, at that value alone (`siteEqualities`), which no key of
 * `bindings` binds (`keyedApart`). The key set holds each key once, so a source it derives (`readAt`) is read LATERAL
 * again for each of its rows (LowerContext sourceAs), never once a value of what it reads of them, a cache no key could
 * hit.
 */
const keySetOf = (
	cx: LowerContext,
	o: Occurrence,
	bindings: NonEmptyReadonlyArray<KeyBinding>,
	scope: (scope: Env, at: ReadonlyArray<Expr>) => Env,
	held: ColumnEqualities
): { readonly keySet: KeySet; readonly site: RowSite } => {
	const source = o.source
	const origin = { kind: "node", node: source.id } as const
	const name = cx.relationAlias(origin)
	const keys = mapNonEmpty(bindings, (k) => ({ ...k, as: cx.supply.column(origin) }))
	return {
		keySet: { name, keys },
		site: {
			after: [],
			held,
			read: (_columnsOf, within) => {
				const alias = cx.relationAlias(origin)
				const rows = sourceAtKey(
					cx,
					source,
					scope(
						within,
						keys.map((k) => col(alias, k.as))
					),
					siteEqualities(
						held,
						keys.flatMap((k) =>
							k.kind === "bound" ? [{ column: k.bound, value: equalTo(col(alias, k.as)) }] : []
						)
					)
				)
				const heading = cx.narrowing.heading(source)
				const carried = keys.flatMap((k) => (k.kind === "correlated" ? [k] : []))
				const named = cx.freshColumns(
					heading.map((c) => c.name),
					origin
				)
				const columns = [...named.map((n) => n.column), ...carried.map((k) => k.as)]
				const at = cx.relationAlias(origin)
				const query = select(
					factSetCore(
						[
							...headingFacts(heading, rows.map),
							...carried.map((k) => ({ target: target(col(alias, k.as)), type: k.type }))
						],
						[cteRefAs(name, alias), rows.item],
						[]
					)
				)
				return {
					item: derived(namedQuery(query, columns), at, false),
					alias: at,
					columns,
					map: namedMap(at, named)
				}
			}
		}
	}
}

/**
 * The equalities a row site of a region's chain reads its source at (siteReads, keySetOf): `held`, each entry of
 * the region's restriction it holds at a column of its source, which the region then states none of again there
 * (match-region RowSite `held`, `restrictedParts`), and `bound`, the value each column the rows before it bind is bound
 * to (a step's column, or its key set's), but at a column `held` holds at one value (ColumnValue `equal`: a constant,
 * a parameter or a column of a level enclosing the region, one for each evaluation of it). There the restriction's
 * value is the least variable value bound to the column, the seek's constant, and the rows before it, read at that value
 * already, would state it again: the stated-once property's attachment of a join's rows read C at its prefix k1 as
 * `c.k1 = <the parent's k1>` and `c.k1 = k.k1`, its key set the DISTINCT of B's k1 at the parent's, and the region
 * stated `s.k1 = <the parent's k1>` of the site's rows a third time. A key set's column never wins over it: a sitting's
 * content in one region then sought the attributes at their key set's columns, and not at the served document's package
 * and path, where it sought the nodes (test/pg/lower-shapes/prefix-range.test.ts).
 */
const siteEqualities = (held: ColumnEqualities, bound: ColumnEqualities): ColumnEqualities => {
	const apart = new Set(
		keyedApart(
			held,
			bound.map((b) => b.column)
		)
	)
	return [...held, ...bound.filter((b) => apart.has(b.column))]
}

/**
 * The columns `held` holds at one value for each evaluation of a region (ColumnValue `equal`: a constant, a parameter or
 * a column of a level enclosing it), which a key set keys none of and a row site reads at that value alone
 * (`keyedApart`, the one decision both read).
 */
const fixedBy = (held: ColumnEqualities): ReadonlySet<FieldName> =>
	new Set(held.filter((h) => h.value.kind === "equal").map((h) => h.column))

/**
 * The columns of `keys` read apart from the restriction: those a key set of a step keys (heldChain atKeySet), and those
 * a row site reads at the rows before it (`siteEqualities`), every one but those `held` fixes (`fixedBy`), which the
 * site reads at the restriction's value alone: one decision, so a key set never holds a column its site reads at the
 * restriction's value. A key set over a
 * fixed column holds one value of it, the DISTINCT over the rows before it a no-op the site never reads: metis's sitting
 * content in one region read the served document's attributes at a key set of its package and path, both fixed by the
 * served document, so each served document paid a CTE, an Aggregate and a DISTINCT sorting every attribute it read
 * (test/pg/lower-shapes/prefix-range.test.ts).
 */
const keyedApart = (
	held: ColumnEqualities,
	keys: ReadonlyArray<FieldName>
): ReadonlyArray<FieldName> => {
	const fixed = fixedBy(held)
	return keys.filter((k) => !fixed.has(k))
}

/**
 * Each entry of a region's `restriction` `o` binds a column of, at that column: the entries its row site reads its source
 * at (match-region RowSite `held`), each of a variable of the class `o`'s binding is of.
 */
const heldOf = (
	region: NodeOf<"MatchRegion">,
	o: Occurrence,
	restriction: ColumnEqualities
): ColumnEqualities => {
	const classOf = regionVarClasses(region)
	return o.bindings.flatMap((b) =>
		restriction.flatMap((e) =>
			region.vars.some((v) => v.name === e.column && classOf(v) === classOf(b.var))
				? [{ column: b.column, value: e.value }]
				: []
		)
	)
}

/**
 * `source` read LATERAL at `equalities` in `env`, a derived table: a stored relation fenced at them (`fencedAt`), any
 * other derived at them (`readAt`); a key set's site at each key, and a `once` step's held as a CTE (`onceSite`).
 */
const sourceAtKey = (
	cx: LowerContext,
	source: RelNode,
	env: Env,
	equalities: ColumnEqualities
): DerivedInput =>
	source.kind === "Base"
		? fencedAt(cx, env, source, equalities)
		: readAt(cx, env, source, equalities, (node, at) => cx.sourceAs(node, at, true))

/**
 * The row site of a `once` step `o` (StepRead): its source read at `held` alone, the restriction's values, which fix
 * every key a key set of it would hold (`keyedApart`), in the region's scope with no row of the region's columns
 * (`scope`, keyScope over no key), held as a MATERIALIZED CTE of the region's query (`holding`), which PostgreSQL
 * evaluates once for each evaluation of the region whatever it plans, and read by name, joined to the rows before it by
 * the region's terms, as a key set's site is, with no key set: each index of the source sought once an evaluation,
 * where a derived table, LATERAL or not, may be read again for each row before it (a nested loop rescans it), the
 * term joining it to them taken into its fence or not.
 */
const onceSite = (
	cx: LowerContext,
	o: Occurrence,
	held: ColumnEqualities,
	scope: (scope: Env, at: ReadonlyArray<Expr>) => Env,
	holding: CteTable<RelNode>
): RowSite => ({
	after: [],
	held,
	read: (_columnsOf, within) => {
		const rows = sourceAtKey(cx, o.source, scope(within, []), held)
		const name = cx.relationAlias({ kind: "node", node: o.source.id })
		holding.ctes.add({ name, materialized: "MATERIALIZED", query: rows.item.query })
		return {
			...rows,
			item: definedRefAs(definedCte(name, rows.columns, rows.item.query), rows.alias)
		}
	}
})

/**
 * The row sites of a region's chain as its parts read them (match-region RowSites): each of `sites` (share/sites.ts
 * chainSites, the one decision the key analysis reads too) the chain fences, lowered at the values the steps before it
 * bind and the restriction the region holds (`siteEqualities`), each column it binds at the column of the first step
 * before it that binds the same variable class, or at the restriction's value, the restriction walked into it
 * (share/keyed.ts pushedInto) so its own chain reads its relations at those values, where a WHERE over its rows left its
 * join to PostgreSQL's estimates inside the fence; a site read at its key set is its key set's (keySetOf).
 */
const siteReads = (
	cx: LowerContext,
	sites: ReadonlyArray<ChainSite>,
	restriction: ColumnEqualities
): RowSites =>
	new Map(
		sites.map((site) => {
			const o = site.occurrence
			const held = site.held.flatMap((h) =>
				restriction.flatMap((e) =>
					e.column === h.variable ? [{ column: h.column, value: e.value }] : []
				)
			)
			const source = o.source
			const read: RowSite = {
				after: [...new Set(site.columns.map((c) => c.occurrence))],
				held,
				read: (columnsAt, scope) =>
					readAt(
						cx,
						scope,
						source,
						siteEqualities(
							held,
							site.columns.map((c) => ({
								column: c.column,
								value: equalTo(columnIn(columnsAt(c.occurrence), c.at))
							}))
						),
						(node, at) => cx.sourcePerValue(node, at, "repeating")
					)
			}
			return [o, read] as const
		})
	)

/**
 * A stored relation read at `equalities` in `scope`, LATERAL, a fence PostgreSQL neither pulls up nor reorders
 * (step/index.ts fencedRead): a seek of its key at those values, its rows there alone, which no restriction placed on
 * the relation itself would hold (`restrictedAt` restricts none); again for each row of the key set it is read at
 * (keySetOf), which holds each key once, or once for each evaluation of its region (`onceSite`).
 */
const fencedAt = (
	cx: LowerContext,
	scope: Env,
	source: NodeOf<"Base">,
	equalities: ColumnEqualities
): DerivedInput => {
	const rows = cx.sourceAs(source, scope, true)
	const heading = cx.narrowing.heading(source)
	const kept = equalitiesOver(cx, heading, rows.map, equalities)
	return derivedInput(
		cx.wrapAs(
			headingRead(heading, rows.map, rows.item, kept.conditions, kept.among),
			heading,
			{ kind: "node", node: source.id },
			true
		),
		`a stored relation read at values (Base ${source.id})`
	)
}

/** A source read as a derived table (sql/ast.ts FromSource `derived`), its query the one it states. */
type DerivedInput = InputSource & {
	readonly item: Extract<FromSource, { readonly kind: "derived" }>
}

/** `rows`, read as a derived table (DerivedInput): any other item is a defect of the lowering that read `what`. */
const derivedInput = (rows: InputSource, what: string): DerivedInput => {
	const item = rows.item
	return item.kind === "derived" ? { ...rows, item } : defect(`${what} read as a derived table`)
}

/**
 * `source` read at `equalities` in `scope`, LATERAL as `lateral` reads it (`restrictedAt`): again for each row of a key
 * set (keySetOf), which holds each key once, and at the rows before a fenced site as LowerContext sourcePerValue reads
 * rows that may repeat a value (siteReads), once a value of what it reads of them where its evaluation may read a row
 * it does not deliver; each node under it read at several reads held once in its own query's WITH, where the values it
 * reads of the rows before it are in scope, never in the region's.
 */
const readAt = (
	cx: LowerContext,
	scope: Env,
	source: RelNode,
	equalities: ColumnEqualities,
	lateral: (node: RelNode, scope: Env) => InputSource
): DerivedInput => {
	const own = cx.openCtes<RelNode>()
	const rows = derivedInput(
		lateral(source, restrictedAt(cx, scope, source, equalities, own)),
		`a source read at values (${source.kind} ${source.id})`
	)
	return { ...rows, item: { ...rows.item, query: withLeading(rows.item.query, heldCtes(own)) } }
}

/**
 * `env` with `source` read at `equalities`: held at them where its lowering places a restriction inside it
 * (context.ts holdsInside), and every node under it they reach (share/keyed.ts pushedInto) lowered at them, each read at
 * several reads held once in `holding`.
 */
const restrictedAt = (
	cx: LowerContext,
	env: Env,
	source: RelNode,
	equalities: ColumnEqualities,
	holding: CteHolding<RelNode>
): Env => {
	const walked = pushedInto(cx, source, equalities, "held", holding)
	return heldEnv(
		restrictedEnv(
			env,
			new Map([
				[source, holdsInside(source, equalities) ? equalities : noRestriction] as const,
				...walked.restricted
			])
		),
		walked.held
	)
}

/**
 * A region's parts in `steps`' order, each step whose derived table reads another occurrence's columns placed after
 * that occurrence: a correlated source's correlation is lowered at the column of the occurrence that first bound its
 * variable in placement order (match-region regionParts), which the chain's order may place later, and a fenced LATERAL
 * step reads only the steps before it. So each step is the first in `steps`' order whose reads of the region are all
 * placed (FOLDKEY's ordering of the key's chain, the one ordering of either chain): the agreement's owned items, bound
 * at a tag's item, read the stage occurrence's id the placement bound it to, where the key's order led with the owned
 * items and the fenced read named an alias not yet in scope; a test's suspensions before its response snapshots, the
 * snapshot's instant they compare read beside them (qti-pie's ledger judge). Placement order is such an order, so one
 * always stands.
 */
const readableOrder = <T extends { readonly part: PlacedOccurrence }>(
	steps: ReadonlyArray<T>,
	within: ReadonlySet<string>
): ReadonlyArray<T> => {
	const placed: Array<T> = []
	const pending = [...steps]
	while (pending.length > 0) {
		const next = pending.findIndex(({ part }) =>
			[...itemReads(part.item, within)].every(
				(alias) => alias === part.alias || placed.some((q) => q.part.alias === alias)
			)
		)
		const [step] = next < 0 ? [] : pending.splice(next, 1)
		if (step === undefined) {
			defect(
				"a region's occurrences in an order each reads only those before it, as placement orders them"
			)
		}
		placed.push(step)
	}
	return placed
}

/**
 * A step of a region's chain as its parts place it (`chainedParts`): its part (match-region PlacedOccurrence) and how it
 * is read (StepRead), the lead free, where it stands.
 */
type ChainedPart = StepRead & { readonly part: PlacedOccurrence }

/** The part of each of a region's occurrences, `occurrences` its parts' every one (match-region regionParts). */
const partsOf = (
	occurrences: ReadonlyArray<PlacedOccurrence>
): ((o: Occurrence) => PlacedOccurrence) => {
	const partOf = new Map(occurrences.map((p) => [p.occurrence, p] as const))
	return (o) => defined(partOf.get(o), "a region's part of each of its occurrences")
}

/** A chain's steps, each with its part (`part`), in the order the chain reads them (readableOrder). */
const chainedParts = (
	part: (o: Occurrence) => PlacedOccurrence,
	plan: HeldChain
): ReadonlyArray<ChainedPart> => {
	const steps: ReadonlyArray<ChainedPart> = [
		{ read: "free", part: part(plan.lead.occurrence) },
		...plan.rest.map((s) => ({ ...s, part: part(s.occurrence) }))
	]
	return readableOrder(steps, new Set(steps.map((p) => p.part.alias)))
}

/**
 * A fenced chain step's query read in place (chainedSelect) by `reads`, the terms and memberships its fence holds of
 * its rows, aliased `alias`: a simple query (sql/pull-up.ts simpleColumns: one core of no DISTINCT, grouping, order,
 * bound or WITH, no call over rows, set-returning or VOLATILE call among its targets, each column one target's), its
 * core, and the hooks that read each of its columns at the target that names it. Its WHERE stands below every call
 * its targets make, so a term holds there as it holds of its outputs. None for any other query, nor where one of
 * `reads` reads a target holding a sub-query, which the term would print a second time beside its target.
 */
const readInPlace = (
	query: OperandSelect,
	alias: string,
	reads: ReadonlyArray<Expr>
): { readonly core: SelectCore; readonly hooks: AstHooks } | undefined => {
	const simple = simpleColumns(query)
	if (simple === undefined) {
		return undefined
	}
	const at = (column: string): Expr =>
		defined(simple.columns.get(column), "a fenced step's column, one target's")
	/** The target of each column `reads` reads, once for each read. */
	const read: Array<Expr> = []
	for (const e of reads) {
		visitExpr(e, {
			...inertVisitor,
			expr: (x) => {
				if (x.kind === "column" && x.table === alias) {
					read.push(at(x.column))
				}
			}
		})
	}
	return read.some(holdsSubquery)
		? undefined
		: {
				core: simple.core,
				hooks: {
					...identityHooks,
					expr: (e: Expr) => (e.kind === "column" && e.table === alias ? at(e.column) : e)
				}
			}
}

/**
 * A region read along its chain (heldChain), its steps `placed` in the order the chain reads them (chainedParts):
 *
 *   SELECT <targets> FROM <lead>, LATERAL (SELECT <its columns> FROM <a fenced step> AS n WHERE <its terms> OFFSET 0)
 *     AS <it>, <a free step>, ... WHERE <every term no fenced step brings in last>
 *
 * Each term stands at the step that brings in the last occurrence it reads, as in a JOIN chain (regionSelect): inside a
 * fenced step's fence, where it reads the values of the steps before it, and in WHERE for every other step. So each
 * stored relation the chain binds on a declared-key prefix seeks the values of the rows before it, whatever PostgreSQL
 * estimates of either: a fold of a child's attempts at a stage reads the stage's item sessions by (child, stage), then
 * each session's attempts by its key, never every attempt of the child first; an item's variables read beside the
 * call's answered items, a carried share no index reads, are read at each answer's key, never hashed whole. A fenced
 * step's fence reads its item's columns (match-region PlacedOccurrence `columns`), whatever item its part is.
 * The chain is all of the region's occurrences (regionSelect) or some (chainSelect), the set `rows` makes of its FROM
 * items, its WHERE and its memberships, each column read through `rename` where a key set's CTE carries it; a term
 * that reads an occurrence the chain leaves out stands with that occurrence, outside it. Each membership the region
 * holds (RestrictedParts `among`) stands as a term does, at the step that brings in the last occurrence its columns
 * read: in a fenced step's own level, where an index of the step's relation searches the rows' distinct tuples at
 * the values the steps before it bind, and at the level of every other step's terms, a key set's CTE or the region's.
 */
const chainedSelect = (
	cx: LowerContext,
	parts: RestrictedParts,
	placed: ReadonlyArray<ChainedPart>,
	rows: (
		from: ReadonlyArray<FromItem>,
		where: ReadonlyArray<Expr>,
		among: ReadonlyArray<Among>,
		rename: (e: Expr) => Expr
	) => Select
): Select => {
	const region = new Set(parts.occurrences.map((p) => p.alias))
	/** Each step's place in the chain, by its alias. */
	const stepAt = new Map(placed.map((p, i) => [p.part.alias, i] as const))
	/**
	 * Each step's terms and memberships (RestrictedParts `among`): each stands at the step that brings in the last
	 * occurrence it reads, the first step where it reads none, and none reads an occurrence the chain leaves out.
	 */
	const termsAt = placed.map((): Array<Expr> => [])
	const amongAt = placed.map((): Array<Among> => [])
	/** The step a read of the region's occurrences `reads` stands at: none where it reads one the chain leaves out. */
	const stepOf = (reads: ReadonlySet<string>): ReadonlyArray<number> => {
		let at = 0
		for (const alias of reads) {
			const i = stepAt.get(alias)
			if (i === undefined) {
				return []
			}
			at = Math.max(at, i)
		}
		return [at]
	}
	for (const e of parts.conditionsIn(placed.map((p) => p.part.alias)).flatMap(sqlConjuncts)) {
		for (const i of stepOf(exprReads(e, region))) {
			termsAt[i]?.push(e)
		}
	}
	for (const among of parts.among) {
		for (const i of stepOf(new Set(among.columns.flatMap((c) => [...exprReads(c.expr, region)])))) {
			amongAt[i]?.push(among)
		}
	}
	const itemOf = (p: ChainedPart, i: number): FromItem => {
		if (p.read !== "fenced") {
			return p.part.item
		}
		const { item, alias, columns } = p.part
		const inside = termsAt[i] ?? []
		const among = amongAt[i] ?? []
		const terms = [...inside, ...among.flatMap((a) => a.columns.map((c) => c.expr))]
		/**
		 * The step's LATERAL: its item's, once a value of what it reads (sql/ast.ts Lateral), where its terms read the step
		 * alone, so it reads what its item reads and nothing more; else again for each row, its terms reading the steps
		 * before it at values the chain knows no type of, so none a hash class is known to serve.
		 */
		const lateral =
			item.kind === "derived" &&
			item.lateral === "perValue" &&
			terms.every((e) => [...exprReads(e, region)].every((a) => a === alias))
				? "perValue"
				: true
		if (item.kind === "derived") {
			const query = item.query
			/** A step read in place (readInPlace): its terms in its own WHERE, OFFSET 0 on it, no second column list. */
			const inPlace = readInPlace(query, alias, terms)
			if (inPlace !== undefined) {
				const body = inPlace.core
				return derived(
					{
						...query,
						body: withAmong(
							{
								...body,
								where: [
									...nestedConjuncts(body.where),
									...inside.map((e) => transformExpr(e, inPlace.hooks))
								]
							},
							among.map((a) => amongColumnsMapped(a, (e) => transformExpr(e, inPlace.hooks)))
						),
						fence: "barrier"
					},
					alias,
					lateral
				)
			}
		}
		const inner = cx.relationAlias({ kind: "node", node: p.part.occurrence.source.id })
		const atInner = {
			...identityHooks,
			expr: (e: Expr) => (e.kind === "column" && e.table === alias ? { ...e, table: inner } : e)
		}
		return derived(
			fencedRead(
				columns.map((c) => target(col(inner, c))),
				sourceAs(item, inner),
				inside.map((e) => transformExpr(e, atInner)),
				among.map((a) => amongColumnsMapped(a, (e) => transformExpr(e, atInner)))
			),
			alias,
			lateral
		)
	}
	/**
	 * The rows before a `keyset` or a `once` step, as the region reads them from then on: each a CTE of the region's
	 * query (HeldSite `holding`), every column of each item before it under a fresh column (`renames`, a column to the
	 * CTE's, a column read through an earlier CTE moving on with it, so a second key set's rows read the first's columns
	 * where the second CTE carries them), its terms the WHERE of the rows they bring in; and a `keyset` step's key set
	 * (`keyed`). Held so, the rows before the step and its site, a CTE too (`onceSite`) or derived at each key of the key
	 * set, are each read once for each evaluation of the region, and joined by the region's terms however PostgreSQL
	 * joins them: a nested loop rescans a CTE's rows, never its source's index.
	 */
	const renames = new TupleMap<readonly [string, string], readonly [string, string]>()
	/** A column a rename moves read under its new name, every other expression as it stands. */
	const renamed = (x: Expr): Expr => {
		const at =
			x.kind === "column" && x.table !== undefined ? renames.get([x.table, x.column]) : undefined
		return at === undefined ? x : col(at[0], at[1])
	}
	const renaming = new Transform({ ...identityHooks, expr: renamed })
	/** Where no key set carried a column yet, `renames` moves none: every expression and item reads as it stands. */
	const rename = (e: Expr): Expr => (renames.size === 0 ? e : renaming.expr(e))
	const renameItem = (item: FromItem): FromItem =>
		renames.size === 0 ? item : renaming.fromItem(item)
	/** Each step placed so far, by its occurrence: the rows before the step at hand. */
	const before = new Map<Occurrence, PlacedOccurrence>()
	let from: Array<{
		readonly item: FromItem
		readonly alias: string
		readonly columns: ReadonlyArray<string>
	}> = []
	let pending: Array<Expr> = []
	let pendingAmong: Array<Among> = []
	/**
	 * The key set of a `keyset` step over the rows before it, held as the CTE `held`, read under `alias` (KeySet): its
	 * CTE, the DISTINCT of its keys' columns, among `holding`; and the terms joining the step's rows to the rows before it
	 * at each correlated key its site carries, which no term of the region's states.
	 */
	const keyed = (
		p: ChainedPart & { readonly read: "keyset" },
		holding: CteTable<RelNode>,
		held: string,
		alias: string
	): Array<Expr> => {
		const keySet = p.keySet
		const origin = { kind: "node", node: p.part.occurrence.source.id } as const
		const keyAlias = cx.relationAlias(origin)
		/** A column of the rows before the step read through the key set's own alias of their CTE. */
		const atKey = {
			...identityHooks,
			expr: (x: Expr) => (x.kind === "column" && x.table === alias ? { ...x, table: keyAlias } : x)
		}
		holding.ctes.add({
			name: keySet.name,
			materialized: "MATERIALIZED",
			query: namedQuery(
				select(
					distinctCore(
						mapNonEmpty(keySet.keys, (k) =>
							target(
								transformExpr(
									rename(
										columnIn(
											defined(before.get(k.occurrence), "a key column's step before its key set")
												.map,
											k.column
										)
									),
									atKey
								)
							)
						),
						[cteRefAs(held, keyAlias)],
						[]
					)
				),
				keySet.keys.map((k) => k.as)
			)
		})
		return keySet.keys.flatMap((k) =>
			k.kind === "correlated"
				? [
						cx.equal(
							k.type,
							col(p.part.alias, k.as),
							columnIn(
								defined(before.get(k.occurrence), "a key column's step before its key set").map,
								k.column
							)
						)
					]
				: []
		)
	}
	for (const [i, p] of placed.entries()) {
		if (p.read === "keyset" || p.read === "once") {
			const origin = { kind: "node", node: p.part.occurrence.source.id } as const
			const held = cx.relationAlias(origin)
			const alias = cx.relationAlias(origin)
			const carried = from.flatMap((f) =>
				f.columns.map((c) => ({ alias: f.alias, column: c, as: cx.supply.column(origin) }))
			)
			const heldQuery = operandSelect(
				withAmong(
					keyedRead(
						carried.map((c) => target(col(c.alias, c.column))),
						from.map((f) => renameItem(f.item)),
						pending.map(rename)
					),
					pendingAmong.map((a) => amongColumnsMapped(a, rename))
				)
			)
			const heldCte = definedCte(
				held,
				carried.map((c) => c.as),
				heldQuery
			)
			p.holding.ctes.add({
				name: held,
				materialized: "MATERIALIZED",
				query: namedQuery(heldQuery, heldCte.columns)
			})
			/** Each carried column's new place, and every column read through one before it moved on with it. */
			const moved = new TupleMap<readonly [string, string], readonly [string, string]>()
			for (const c of carried) {
				moved.set([c.alias, c.column], [alias, c.as])
			}
			const onward = [...renames].flatMap(([read, at]) => {
				const now = moved.get(at)
				return now === undefined ? [] : [[read, now] as const]
			})
			for (const [read, at] of [...onward, ...moved]) {
				renames.set(read, at)
			}
			from = [{ item: definedRefAs(heldCte, alias), alias, columns: heldCte.columns }]
			pending = p.read === "keyset" ? keyed(p, p.holding, held, alias) : []
			pendingAmong = []
		}
		from.push({ item: itemOf(p, i), alias: p.part.alias, columns: p.part.columns })
		before.set(p.part.occurrence, p.part)
		if (p.read !== "fenced") {
			appendAll(pending, termsAt[i] ?? [])
			appendAll(pendingAmong, amongAt[i] ?? [])
		}
	}
	return rows(
		from.map((f) => renameItem(f.item)),
		pending.map(rename),
		pendingAmong.map((a) => amongColumnsMapped(a, rename)),
		rename
	)
}

/** A value among a restriction's rows (ColumnValue `among`). */
type AmongValue = Extract<ColumnValue, { readonly kind: "among" }>

/** An entry of a region's restriction at a value among its rows (AmongValue), beside the variable its column names. */
interface AmongEntry {
	readonly entry: ColumnEqualities[number]
	readonly v: VarDecl
	readonly at: AmongValue
}

/**
 * What an occurrence binds of one restriction's rows (amongOnce): `held`, each entry of them whose class it binds at a
 * column its read holds it at (restrictedParts `holds`); `own`, each other entry whose class it binds, the tuple it
 * would state; and `columns`, each own entry's column, the first column of its source binding its class, one column
 * of the tuple where it binds two columns of one class, which the region equates already.
 */
interface AmongBound {
	readonly part: PlacedOccurrence
	readonly held: ReadonlySet<ColumnEqualities[number]>
	readonly own: ReadonlySet<ColumnEqualities[number]>
	readonly columns: ReadonlyMap<ColumnEqualities[number], Expr>
}

/**
 * The columns of a region's occurrences among a restriction's rows (context.ts RestrictedColumn) at `entries`, each of
 * them at a value among one restriction's rows (AmongValue), stated once for the region. Of one restriction's rows an
 * occurrence binds a set of entries (AmongBound): those its read holds, the region states none of, and the rest, its
 * own, it states at the first occurrence of `order` binding them where no occurrence of `order` before it holds them
 * all, none binds more of them as its own, and none before it binds the same, and nowhere else. The region equates each
 * class's bindings (RegionParts conditionsIn: a class among the rows is no one value, so none is `fixed`), so the
 * membership of the tuple of one occurrence holds of every occurrence binding its classes or some of them, as an
 * occurrence's read holding them holds of those: attribute (package, start) among the rows beside node (package, start)
 * among them, node equal to attribute at both, was two DISTINCT driving items of one CTE's rows CROSS JOINed
 * (sql/bind.ts), one redundant, in 22 fill statements of each of qti-pie's pantry and ledger. Sets no occurrence of
 * `order` holds within another's are each stated, a superset of the tuples where they split one, as columns of two
 * relations are and a tuple whose read holds some of its entries is (context.ts restrictedBy: the condition the
 * restriction serves meets the tuples exactly), and none at an occurrence `order` leaves out, which its reader reads
 * none of (chainSelect's chain). Each in `occurrences`' order, its entries in `entries`' order.
 */
const amongOnce = (
	entries: ReadonlyArray<AmongEntry>,
	occurrences: ReadonlyArray<PlacedOccurrence>,
	order: ReadonlyArray<PlacedOccurrence>,
	classOf: (v: VarDecl) => VarId,
	holds: (p: PlacedOccurrence, entry: ColumnEqualities[number]) => boolean
): ReadonlyArray<RestrictedColumn> => {
	/** The entries of each restriction's rows, in `entries`' order. */
	const groups = new Map<AmongRows, Array<AmongEntry>>()
	for (const e of entries) {
		const group = groups.get(e.at.rows)
		if (group === undefined) {
			groups.set(e.at.rows, [e])
		} else {
			group.push(e)
		}
	}
	const boundOf = (p: PlacedOccurrence, group: ReadonlyArray<AmongEntry>): AmongBound => {
		const held = new Set<ColumnEqualities[number]>()
		const columns = new Map<ColumnEqualities[number], Expr>()
		for (const { entry, v, at } of group) {
			const bindings = p.occurrence.bindings.filter((b) => classOf(b.var) === classOf(v))
			const [first] = bindings
			if (bindings.some((b) => holds(p, { column: b.column, value: at }))) {
				held.add(entry)
			} else if (first !== undefined) {
				columns.set(entry, columnIn(p.map, first.column))
			}
		}
		return { part: p, held, own: new Set(columns.keys()), columns }
	}
	/** Each restriction's rows' occurrences of `order` that state their own entries, by occurrence. */
	const stated = new Map<AmongRows, ReadonlyMap<PlacedOccurrence, AmongBound>>()
	for (const [rows, group] of groups) {
		const bound = order.map((p) => boundOf(p, group))
		/** Whether `q`, at `j` in `order`, holds or states the own entries of `p` at `i`, so `p` states none. */
		const covers = (p: AmongBound, i: number, q: AmongBound, j: number): boolean =>
			(j < i && p.own.isSubsetOf(q.held)) ||
			(p.own.isSubsetOf(q.own) && (j < i || q.own.size > p.own.size))
		stated.set(
			rows,
			new Map(
				bound.flatMap((p, i) =>
					p.own.size > 0 && bound.every((q, j) => j === i || !covers(p, i, q, j))
						? [[p.part, p] as const]
						: []
				)
			)
		)
	}
	return entries.flatMap(({ entry, v, at }) =>
		occurrences.flatMap((p): ReadonlyArray<RestrictedColumn> => {
			const column = defined(stated.get(at.rows), "an entry's rows' occurrences")
				.get(p)
				?.columns.get(entry)
			return column === undefined ? [] : [{ type: v.type, column, at }]
		})
	)
}

/**
 * A region's parts at the restriction it holds (`restrictedParts`), its conditions in an order stated at it and its
 * memberships (sql/ast.ts Among) beside them.
 */
type RestrictedParts = Omit<ReturnType<typeof regionParts>, "conditionsIn"> & {
	readonly conditionsIn: (aliases: ReadonlyArray<string>) => ReadonlyArray<Expr>
	readonly among: ReadonlyArray<Among>
}

/**
 * A region's parts read at the restriction it holds in `env` (context.ts restrictsInside), each restricted variable at
 * its value in every occurrence that binds it or one its equalities join, so each relation a chain reads seeks the value
 * itself, and at the bounds its reader implies (`impliedBounds`), both after the region's own conditions in whichever
 * order states them (RegionParts conditionsIn); the columns of one occurrence among a restriction's rows one
 * membership of their tuple (context.ts restrictedBy), which its level holds beside its conditions (`among`), stated
 * once for the region (`amongOnce`) at the occurrences `order` reads, its reader's order. An occurrence whose source
 * holds the value itself (context.ts heldUnder), a union or a region the walk restricted there, or whose row site's
 * read states it (match-region RowSite `held`, `siteEqualities`), is read at it already, so the region states none of
 * it there. A class of variables the restriction holds
 * at one value (ColumnValue `equal`) has each of its bindings at it, stated or held, and each variable its correlation
 * gives its value (RegionParts `correlationValued`), stated, so every value the class takes is at it and the region
 * equates no two of them (RegionParts conditionsIn `fixed`): a correlated region whose output a correlation alone
 * values, read at a parent's value, held that column at none, and its reader, which reads the region as holding it,
 * kept every row of it (a closure's step read its base region at the row it joins, the base's equality of the
 * correlated column to the joined one lost). PostgreSQL states a class holding a constant as each member's equality
 * with it, never one of two members (equivclass.c generate_base_implied_equalities_const): member-control's region
 * of a member's places and the attempts in force at their key set, each held at the package beneath it, joined the
 * two at the package again, a hash join's condition reading the stated scope's bound package (Law 2). A class among
 * a restriction's rows is no one value, two of its bindings among them each at a row of its own, so they stay equated.
 */
const restrictedParts = (
	cx: LowerContext,
	node: NodeOf<"MatchRegion">,
	env: Env,
	lowered: ReturnType<typeof regionParts>,
	order: ReadonlyArray<PlacedOccurrence>
): RestrictedParts => {
	const restriction = env.restricted.get(node) ?? noRestriction
	const classOf = regionVarClasses(node)
	/** Each entry of the restriction beside the variable its column names, the region's heading's. */
	const entries = restriction.flatMap((e) => {
		const v = node.vars.find((x) => x.name === e.column)
		return v === undefined ? [] : [{ e, v }]
	})
	/** The entries at one value (ColumnValue `equal`), and those among a restriction's rows (AmongEntry). */
	const equal = entries.flatMap(({ e, v }) =>
		e.value.kind === "equal" ? [{ v, value: e.value }] : []
	)
	const among = entries.flatMap(({ e, v }): ReadonlyArray<AmongEntry> =>
		e.value.kind === "among" ? [{ entry: e, v, at: e.value }] : []
	)
	const fixedClasses = new Set(equal.map(({ v }) => classOf(v)))
	const fixed = new Set(node.vars.filter((v) => fixedClasses.has(classOf(v))))
	/**
	 * Whether an occurrence's read holds an entry of the restriction at a column of its source already: its source
	 * holds it (context.ts heldUnder), or its row site's read states it (match-region RowSite `held`).
	 */
	const holds = (p: PlacedOccurrence, entry: ColumnEqualities[number]): boolean =>
		heldUnder(env, p.occurrence.source, [entry]).length > 0 ||
		(lowered.sites.get(p.occurrence)?.held ?? noRestriction).some(
			(h) => h.column === entry.column && h.value === entry.value
		)
	/** The values of `v`'s class its correlation gives a variable of it (RegionParts `correlationValued`), at `at`. */
	const correlated = (v: VarDecl, at: ColumnValue): ReadonlyArray<RestrictedColumn> =>
		lowered.correlationValued.flatMap((c) =>
			classOf(c.v) === classOf(v) ? [{ type: v.type, column: c.e, at }] : []
		)
	/**
	 * A column equal to a value (ColumnValue `equal`) is stated at every binding of its class no read holds it at, each
	 * relation a chain reads seeking the value itself, and at each correlation's value; one among a restriction's rows
	 * once for the region (`amongOnce`), and at a correlation's value where no occurrence of `order` binds its class,
	 * the region equating the two where one does.
	 */
	const held = restrictedBy(cx, [
		...equal.flatMap(({ v, value }) =>
			lowered.occurrences.flatMap((p) =>
				p.occurrence.bindings.flatMap((b) =>
					classOf(b.var) === classOf(v) && !holds(p, { column: b.column, value })
						? [{ type: v.type, column: columnIn(p.map, b.column), at: value }]
						: []
				)
			)
		),
		...amongOnce(among, lowered.occurrences, order, classOf, holds),
		...equal.flatMap(({ v, value }) => correlated(v, value)),
		...among.flatMap(({ v, at }) =>
			order.some((p) => p.occurrence.bindings.some((b) => classOf(b.var) === classOf(v)))
				? []
				: correlated(v, at)
		)
	])
	const extra = [...held.conditions, ...impliedBounds(node, cx, env, lowered)]
	const conditionsIn = (aliases: ReadonlyArray<string>): ReadonlyArray<Expr> => [
		...lowered.conditionsIn(aliases, fixed),
		...extra
	]
	return {
		...lowered,
		conditions: conditionsIn(lowered.occurrences.map((p) => p.alias)),
		conditionsIn,
		among: held.among
	}
}

/**
 * The rows of a chain over some of a region's occurrences (cte-policy keyedRegionChain over them), printed as the
 * region's own chain is (chainedSelect), its lead where it stands and each next step fenced at the values those before
 * it bind: SELECT DISTINCT of each target's variable, under PostgreSQL's equality, a value set its reader reads rows at
 * and never delivers (page/rows.ts drivenRows), read at the first step binding it, over the chain's occurrences and
 * the terms that read them alone, each variable the region is restricted at in `env` (restrictedEnv, a column of the
 * region's heading at its value) at that value at each occurrence binding it, as a region read at a restriction it
 * holds is (`restrictedParts`). A page's value set is one: the window's region but its driver, chained from the call's
 * values, a value a filter over the region fixes held as its restriction (lower/shapes/page). Undefined where no step
 * of the chain binds a target's variable's class, or where a call's evaluation stands among the region's FROM items
 * (match-region regionEvaluations), which a chain of its occurrences alone does not read.
 */
export const chainSelect = (
	cx: LowerContext,
	env: Env,
	region: NodeOf<"MatchRegion">,
	steps: NonEmptyReadonlyArray<ChainStep>,
	targets: NonEmptyReadonlyArray<{ readonly name: string; readonly var: VarDecl }>
): Select | undefined => {
	const classOf = regionVarClasses(region)
	/**
	 * Each target at the first step of the chain binding its variable's class, the lead first, and the column it binds
	 * it at: the region equates the class's members (RegionParts conditionsIn), so each reads the target's value.
	 */
	const bound = mapNonEmpty(targets, (t) =>
		steps
			.flatMap((s) =>
				s.occurrence.bindings.flatMap((b) =>
					classOf(b.var) === classOf(t.var)
						? [{ name: t.name, occurrence: s.occurrence, column: b.column }]
						: []
				)
			)
			.at(0)
	)
	if (!everyDefined(bound)) {
		return undefined
	}
	const evaluating = regionEvaluations(cx, region, env)
	if (evaluating.size > 0) {
		return undefined
	}
	const lowered = regionParts(region, cx, env, evaluating, chainReads(noRowSites))
	const part = partsOf(lowered.occurrences)
	const [lead, ...rest] = steps
	const chained = chainedParts(part, {
		lead,
		rest: rest.map((s) => ({ ...s, read: "fenced" as const }))
	})
	return chainedSelect(
		cx,
		restrictedParts(
			cx,
			region,
			env,
			lowered,
			chained.map((c) => c.part)
		),
		chained,
		(from, where, among, rename) =>
			select(
				withAmong(
					distinctCore(
						mapNonEmpty(bound, (t) =>
							targetAs(rename(columnIn(part(t.occurrence).map, t.column)), t.name)
						),
						from,
						where
					),
					among
				)
			)
	)
}

/** Whether no element of a non-empty list is undefined: the list, each element defined. */
const everyDefined = <A>(
	xs: NonEmptyReadonlyArray<A | undefined>
): xs is NonEmptyReadonlyArray<A> => xs.every((x) => x !== undefined)
