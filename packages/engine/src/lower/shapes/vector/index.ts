import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	extendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { attachmentRefusal } from "#compiler/check/approximate/attach.ts"
import { hnswPolicy } from "#compiler/check/approximate/policy.ts"
import { approximateMisuse } from "#compiler/check/approximate/provenance.ts"
import {
	type Anchor,
	type ApproximateTrace,
	outerReads,
	outerRefusal,
	type QueryVector,
	traceApproximate
} from "#compiler/check/approximate/trace.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { NodeId } from "#compiler/core/ids.ts"
import { type CertificateRule, certificate } from "#compiler/ir/certificate.ts"
import { type FactOrderColumn, factOrderItems } from "#compiler/ir/compare.ts"
import { readsNoRelation } from "#compiler/ir/expr.ts"
import type { NodeOf, RelNode } from "#compiler/ir/rel.ts"
import {
	columnIn,
	type ColumnMap,
	type Env,
	extendEnv,
	factSetCore,
	type InputSource,
	type LowerContext,
	nodeLabel,
	type NodeLowerer,
	refuseStep
} from "#compiler/lower/conservative/context.ts"
import { lowerExpr } from "#compiler/lower/conservative/expr/index.ts"
import { existenceOf, noPair, type Witness } from "#compiler/lower/conservative/semi-join/exists.ts"
import { fencedScan } from "#compiler/lower/shapes/share/fence.ts"
import type { ShapeFacts, Unique } from "#compiler/lower/shapes/share/physical.ts"
import { columnType } from "#compiler/runtime/lower/columns.ts"
import {
	type Expr,
	type FromItem,
	type FromSource,
	type OperandSelect,
	type OrderItem,
	type Target,
	targetColumnName,
	type WithClause
} from "#compiler/sql/ast.ts"
import {
	accessed,
	asc,
	call,
	cast,
	col,
	conjunction,
	derived,
	lit,
	provedCore,
	provedSelect,
	select,
	simpleSelect,
	target,
	targetAs,
	types,
	unitTargets,
	rowCount
} from "#compiler/sql/build.ts"
import type { NameOrigin } from "#compiler/sql/naming.ts"

/** Which form the shape chose: the direct indexed shape, or the one that deduplicates before the bound. */
type ApproximateShape = "indexed" | "deduplicated"

const approximateRule = (shape: ApproximateShape): CertificateRule => `approximateNearest.${shape}`

/** The banned uses of candidates anywhere in the program being lowered. */
const refuseMisuse = (cx: LowerContext, facts: ShapeFacts, at: string): void => {
	const misuse = approximateMisuse(cx.dag, { derivedDefinition: facts.derivedDefinition })
	if (misuse !== undefined) {
		refuseStep("UnsupportedOperation", at, misuse.capability)
	}
}

/** The source's trace on the DAG the rewrites left, which must keep the admitted fragment. */
const traceOf = (node: NodeOf<"ApproximateNearest">, at: string): ApproximateTrace => {
	const trace = traceApproximate(node.source, node.score)
	return !trace.ok ? refuseStep("UnsupportedOperation", at, trace.error) : trace.value
}

/**
 * The proof that the shape owes no DISTINCT before the bound: the facts' proof that the source's rows, as realized, are
 * unique, where no node this statement realizes is realized `distinct`; none otherwise, and the DISTINCT is this
 * statement's. The placement realizes a source it cannot prove unique `distinct`. `members` are the source's nodes
 * this statement realizes itself: the projection and the filters and negations over it, any of which the placement may
 * have realized `distinct`.
 */
const uniqueSource = (
	facts: ShapeFacts,
	node: NodeOf<"ApproximateNearest">,
	members: ReadonlyArray<RelNode>
): Unique | undefined =>
	facts.realization(node.source) === "distinct" ||
	facts.realization(node) === "distinct" ||
	members.some((member) => facts.realization(member) === "distinct")
		? undefined
		: facts.unique(node.source)

/**
 * The order columns after the distance: with a proved key, the fewest leading heading columns that determine one; over
 * the deduplicated facts, the whole heading, which with each float's zero sign after it orders them totally (ir/compare.ts
 * factOrderItems). A column the projection holds
 * constant, a head literal or a parameter, is one value in every row, so it settles no tie and is no order item: a
 * literal there would be a positional reference.
 */
const tieColumns = (
	facts: ShapeFacts,
	node: NodeOf<"ApproximateNearest">,
	unique: Unique | undefined,
	constant: ReadonlySet<FieldName>
): ReadonlyArray<FieldName> => {
	const rest = node.heading.map((c) => c.name).filter((c) => c !== node.score && !constant.has(c))
	if (unique === undefined) {
		return rest
	}
	const chosen: Array<FieldName> = []
	if (facts.keyedBy(node.source, [node.score]) !== undefined) {
		return chosen
	}
	for (const c of rest) {
		chosen.push(c)
		if (facts.keyedBy(node.source, [node.score, ...chosen]) !== undefined) {
			return chosen
		}
	}
	return rest
}

const certify = (
	facts: ShapeFacts,
	node: NodeOf<"ApproximateNearest">,
	shape: ApproximateShape
): void => {
	facts.certify(
		certificate({
			rule: approximateRule(shape),
			inputs: [node.source.id],
			outputs: [node.id],
			premises: [{ kind: "node", node: node.id }],
			context: "queryLocal",
			preservedHeading: node.heading.map((c) => c.name),
			equality: [],
			coercion: [`index:${hnswPolicy.method}`, `opclass:${hnswPolicy.opclass}`],
			params: []
		})
	)
}

/**
 * The bound of the ordered stream an approximate read's filters see: pgvector's own `hnsw.max_scan_tuples`, read where
 * the statement runs, which every login holds as its default beside the iterative scan (policy.ts hnswPolicy,
 * physical/ddl/roles.ts searchPolicySettings), so the stream stops exactly where the scan's iterative search does and a
 * filtered read fills its bound as far as the index would. No number of grizzle's stands here: the bound is the
 * library's own setting. PostgreSQL drives the stream from the HNSW index once its relation holds more rows than the
 * index scan costs over a sorted read of all, and reads a smaller relation whole and sorted, exactly: on PostgreSQL 19
 * with pgvector 0.8.7, over vectors of eight dimensions under a filter and a negation, a sorted read up to 40,000 rows and
 * the index from 50,000, whether the bound is read or written as its 20,000
 * (~/.cache/grizzle/DECLSTATS-work/fence/run5.log, 2026-11-23).
 */
const streamBound = (): Expr =>
	cast(
		call("current_setting", [lit.text(hnswPolicy.maxScanTuples.setting, types.text)]),
		types.integer
	)

/**
 * The searched occurrence's stored relation read as the approximate read's ordered stream (`ordered`): the scan's
 * columns as the region reads them, ordered by the distance of its vector from the query vector by `<=>` and bounded by
 * `streamBound`; the fence the region reads it through (`fence`); and that distance (`distance`), which `carried`
 * delivers from the stream up as a column of its own. A subquery with a LIMIT is neither pulled up nor given a filter
 * from outside (PostgreSQL 19 allpaths.c subquery_is_pushdown_safe), so the region's filters, its other matches and the
 * rule's negations read the stream above it, and no statistic of theirs prices the search: the shape is the program's.
 * Its rows are a set, as the scan's are.
 *
 * A constant query vector stands in the stream itself, which is the fence. A keyed one is read once, bound in one place
 * (QueryVectorRead): the fence reads its anchors' row, `q`, then the stream LATERAL to it, ordered by `<=>` against
 * `q`'s vector, a value its level fixes, so the HNSW index orders by it as by a placeholder, and the order and the
 * delivered distance both read that one column, where each read its own copy of the anchors' subquery. An anchor that
 * holds no row leaves `q`, and so the fence, empty, and the stream is never executed: no graph is scanned for a NULL
 * vector, as one that read the subquery's NULL scanned it until hnsw.max_scan_tuples (measured on PostgreSQL 19 with
 * pgvector 0.8.7 over 50,000 vectors of four dimensions, 2,793 index rows and 43,325 shared buffers for an empty answer).
 */
const fenceOf = (
	cx: LowerContext,
	env: Env,
	trace: ApproximateTrace,
	vector: QueryVectorRead,
	at: string
): {
	readonly fence: OperandSelect
	readonly ordered: OperandSelect
	readonly distance: () => Expr
} => {
	const { scan, body, alias } = fencedScan(
		cx,
		trace.base,
		env,
		at,
		`approximateNearest: the searched relation ${trace.relation} read by one plain scan its ordered stream can bound`
	)
	const origin: NameOrigin = { kind: "node", node: trace.base.id }
	const { value, anchor } = anchoredVector(cx, vector, origin)
	/** The distance of the stream's vector from the query vector's value, which reads no row. */
	const distance = (): Expr => ({
		kind: "binary",
		op: hnswPolicy.operator,
		left: col(alias, cx.names.column(trace.relation, trace.field)),
		right: value,
		schema: cx.names.vectorSchema
	})
	const streamOf = (core: typeof body): OperandSelect => ({
		...scan,
		body: core,
		orderBy: [asc(distance())],
		limit: accessed({ kind: "nearest" }, streamBound())
	})
	if (anchor === undefined) {
		const ordered = streamOf(body)
		return { fence: ordered, ordered, distance }
	}
	/** The scan's outputs, each under a fresh name the fence reads it by and delivers under its own. */
	const outputs = body.targets.map((t) => ({
		expr: t.expr,
		name: targetColumnName(t) ?? defect("a plain scan's output, a column of its table, named"),
		fresh: cx.supply.column(origin)
	}))
	const ordered = streamOf({ ...body, targets: outputs.map((o) => targetAs(o.expr, o.fresh)) })
	const stream = cx.relationAlias(origin)
	const fence = provedSelect(
		"keyed",
		outputs.map((o) => targetAs(col(stream, o.fresh), o.name)),
		[anchor, derived(ordered, stream, true)],
		undefined
	)
	return { fence, ordered, distance }
}

/**
 * The query vector's value as the stream's level reads it, and the anchors' row the fence reads before the stream where
 * it is keyed (QueryVectorRead): a constant's own expression and no row; a keyed one's column of that row, under a fresh
 * alias.
 */
const anchoredVector = (
	cx: LowerContext,
	vector: QueryVectorRead,
	origin: NameOrigin
): { readonly value: Expr; readonly anchor: FromSource | undefined } => {
	switch (vector.kind) {
		case "constant":
			return { value: vector.vector, anchor: undefined }
		case "keyed": {
			const alias = cx.relationAlias(origin)
			return { value: col(alias, vector.column), anchor: derived(vector.read, alias, false) }
		}
	}
}

/** A core's targets with `added` last, at least one under DISTINCT as before. */
const withTarget = <B extends OperandSelect["body"] & { readonly kind: "core" }>(
	body: B,
	added: Target
): B =>
	body.distinct === false
		? { ...body, targets: [...body.targets, added] }
		: { ...body, targets: extendNonEmpty(body.targets, [added]) }

/**
 * `query` with the fence's distance (fenceOf), from the fence wherever beneath it stands in a FROM, delivered as its own
 * last output, under the name answered beside it: the fence's query given the distance as an output of its own, a
 * column named from `origin`, and each core from it up a target reading the one below under a fresh name, so the read
 * above the region orders by the stream's own distance and PostgreSQL reads the stream's order as its own (a sort key it
 * must otherwise compute anew over the stream sorts the whole stream). Each derived table on the way names it among its
 * columns by its query's widened outputs (sql/ast.ts selectColumns). The fence is the derived table whose query orders
 * by the stream, its ORDER BY the one fenceOf made, which the region's naming of its outputs keeps. None where the fence
 * stands nowhere in the FROM lists beneath.
 *
 * A CTE of a WITH on the way whose body the fence stands beneath (`carriedWith`) carries the distance the same way, as
 * a named column of its own (sql/ast.ts Cte, its columns its body's outputs), and a reference to it in a FROM beneath
 * that WITH delivers that column: a region chain that reads a fold at the key set of its rows before it (region/index.ts
 * heldChain `keyset`) holds those rows, the searched relation read through the fence among them, as one MATERIALIZED
 * CTE of the region's query, which its key set and its later steps read. The stream is still computed once in each
 * evaluation of that query, and the key set is the keys of the region's own rows; the CTE's scan keeps no order
 * PostgreSQL knows, so the read above sorts its rows by the delivered distance, at most the stream's bound
 * (`streamBound`) of them.
 */
const carried = (
	cx: LowerContext,
	query: OperandSelect,
	fence: OperandSelect,
	distance: () => Expr,
	origin: NameOrigin,
	ctes: ReadonlyMap<string, string>
): { readonly query: OperandSelect; readonly column: string } | undefined => {
	const body = query.body
	if (body.kind !== "core") {
		return undefined
	}
	const own =
		query.with.kind === "none"
			? undefined
			: carriedWith(cx, query.with, fence, distance, origin, ctes)
	const scope = own === undefined ? ctes : own.scope
	const throughSource = (
		source: FromSource
	): { readonly source: FromSource; readonly value: Expr } | undefined => {
		if (source.kind === "cte") {
			const column = scope.get(source.name)
			return column === undefined
				? undefined
				: { source, value: col(source.alias ?? source.name, column) }
		}
		if (source.kind !== "derived") {
			return undefined
		}
		const inner = deliveredBy(cx, source.query, fence, distance, origin, scope)
		if (inner === undefined) {
			return undefined
		}
		return {
			source: derived(inner.query, source.alias, source.lateral),
			value: col(source.alias, inner.column)
		}
	}
	const throughItem = (
		item: FromItem
	): { readonly item: FromItem; readonly value: Expr } | undefined => {
		if (item.kind !== "joins") {
			const found = throughSource(item)
			return found === undefined ? undefined : { item: found.source, value: found.value }
		}
		const first = throughSource(item.first)
		if (first !== undefined) {
			return { item: { ...item, first: first.source }, value: first.value }
		}
		for (const [at, step] of item.steps.entries()) {
			const found = throughSource(step.source)
			if (found !== undefined) {
				const steps = mapNonEmpty(item.steps, (s, i) =>
					i === at ? { ...s, source: found.source } : s
				)
				return { item: { ...item, steps }, value: found.value }
			}
		}
		return undefined
	}
	for (const [at, item] of body.from.entries()) {
		const found = throughItem(item)
		if (found !== undefined) {
			const from = body.from.map((f, i) => (i === at ? found.item : f))
			return delivering(
				cx,
				{ ...query, with: own === undefined ? query.with : own.with, body: { ...body, from } },
				found.value,
				origin
			)
		}
	}
	return undefined
}

/** `query` delivering the fence's distance (carried): the fence's own query, or one the fence stands beneath. */
const deliveredBy = (
	cx: LowerContext,
	query: OperandSelect,
	fence: OperandSelect,
	distance: () => Expr,
	origin: NameOrigin,
	ctes: ReadonlyMap<string, string>
): { readonly query: OperandSelect; readonly column: string } | undefined =>
	query.orderBy === fence.orderBy
		? delivering(cx, query, distance(), origin)
		: carried(cx, query, fence, distance, origin, ctes)

/**
 * The WITH `w` with each of its CTEs whose body the fence stands beneath, or a CTE before it that carries the distance,
 * carrying the fence's distance (carried), in order, so a CTE that reads one that carries it carries it on: a region
 * chain's rows before each later key set's step read the rows held before the earlier one (region/index.ts
 * chainedSelect). The scope `ctes` with each carrying CTE's name and the distance's column among its own; none where
 * the fence stands beneath no CTE of it.
 */
const carriedWith = (
	cx: LowerContext,
	w: WithClause,
	fence: OperandSelect,
	distance: () => Expr,
	origin: NameOrigin,
	ctes: ReadonlyMap<string, string>
): { readonly with: WithClause; readonly scope: ReadonlyMap<string, string> } | undefined => {
	const scope = new Map(ctes)
	const carrying = mapNonEmpty(w.ctes, (cte) => {
		const inner =
			cte.query.kind === "select"
				? deliveredBy(cx, cte.query, fence, distance, origin, scope)
				: undefined
		if (inner === undefined) {
			return cte
		}
		scope.set(cte.name, inner.column)
		return { ...cte, query: inner.query }
	})
	return carrying.some((c, i) => c !== w.ctes[i])
		? { with: { ...w, ctes: carrying }, scope }
		: undefined
}

/** `query`, of one core, delivering `value` as its last output, under a fresh column named from `origin`. */
const delivering = (
	cx: LowerContext,
	query: OperandSelect,
	value: Expr,
	origin: NameOrigin
): { readonly query: OperandSelect; readonly column: string } | undefined => {
	const body = query.body
	if (body.kind !== "core") {
		return undefined
	}
	const column = cx.supply.column(origin)
	return { query: { ...query, body: withTarget(body, targetAs(value, column)) }, column }
}

/**
 * Approximate nearest candidates in the optimized lowering: the indexed HNSW shape.
 *
 * An ApproximateNearest node over a source the checker admitted (check/approximate/trace.ts) lowers to the one shape
 * an HNSW index serves, which only approximateNearest emits:
 *
 *   SELECT r2.d, r2.c1, r2.c2
 *   FROM (<the rule's region over the searched relation's stream, its filters and negations>) AS r2(c1, c2, d)
 *   [WHERE <the rule's filters and negations above its projection>]
 *   ORDER BY r2.d, r2.c1, r2.c2
 *   LIMIT <the take's bound>
 *
 *   the stream (fenceOf): (SELECT s.c1, s.c2, s.c3, s.c3 OPERATOR("vector_ext".<=>) $2 AS d FROM stored AS s
 *                          ORDER BY s.c3 OPERATOR("vector_ext".<=>) $2 LIMIT current_setting('hnsw.max_scan_tuples'))
 *
 * - The searched occurrence's stored relation is read as an ordered stream, the fence (fenceOf): its scan ordered by
 *   the cosine operator `<=>` from the query vector, the ordering operator of the vector_cosine_ops class, which the
 *   HNSW index serves, never the function `cosine_distance` the exact Distance.cosine lowers to, which no index
 *   orders, and bounded by pgvector's own hnsw.max_scan_tuples (streamBound). `<=>` and `cosine_distance` call one C
 *   function, so every returned score is the admitted native distance, bit for bit.
 * - The distance the stream orders by is delivered up through the region as a column of its own, the region's every
 *   query, CTEs among them, delivering it beside its outputs, so the outer ORDER BY and the score read that one column
 *   and PostgreSQL reads the stream's order as its own: a sort key it computed anew over the stream would sort the
 *   whole stream. The source's projection is lowered here rather than by its own plug-in for that reason: its score is
 *   the delivered distance; the other head terms are lowered as their own expressions.
 * - The rule's region, filters and negations are the eligible universe, lowered by their own plug-ins above the
 *   stream: a subquery with a LIMIT is neither pulled up nor given a filter from outside, so they read the stream above
 *   it, the take's bound is the outer LIMIT, and every filter is evaluated in the same statement before the bound, so
 *   every candidate obeys every filter even when the search underfills, up to the stream's bound. Each node of that
 *   chain must be realized plainly; a DISTINCT on one would hide the column from the index, and is refused rather than
 *   emitted as a broad scan presented as the indexed path. A filter or negation the checker placed above the
 *   projection (an `r.not` whose correlated variables are all head columns) is still the rule's: it is lowered here,
 *   into this statement's WHERE over the projected terms, as the predicate or the EXISTS or NOT EXISTS its own plug-in
 *   would write, so it too restricts the eligible universe before the bound rather than the candidates after it.
 * - Candidate multiplicity is resolved before top-k. Where the physical facts prove the
 *   source's rows unique, a retained candidate key such as (document, revision), the shape has no DISTINCT, and the
 *   order completes the distance with the fewest heading columns that determine a key, so ties at the bound are
 *   settled by the retained key. Where they do not, joins with fanout, projected-key loss or several revisions, the
 *   placement realized the source `distinct` and the shape is SELECT DISTINCT over the whole heading with the distance
 *   then every other column in the order: PostgreSQL still drives it from the HNSW index through an incremental sort
 *   and a Unique node, and repeats never occupy places among the k.
 * - The node is sealed: its consumers read it as a derived table with a LIMIT, which PostgreSQL never pulls up or
 *   pushes a restriction into, so a later filter narrows the delivered candidates rather than the eligible universe,
 *   and a shared search is one CTE, computed once, under the CTE policy.
 *
 * The source is traced again on the DAG the rewrites left, which must keep the admitted fragment, and a source that
 * reads outer rows, or that an attachment's correlation passes through, and a search read inside an attachment's child
 * and outside it, are refused here when the checker could not see them (check/approximate/attach.ts). Banned uses are
 * refused here, where the whole program is in view (check/approximate/provenance.ts): candidates under
 * a page, in recursive feedback, in a law's violation query, or in a derived relation's definition. The shape records
 * a certificate naming the form it chose; the search policy that governs its underfill is check/approximate/policy.ts.
 */
export const approximateLowerer =
	(facts: ShapeFacts): NodeLowerer<"ApproximateNearest"> =>
	(node, cx: LowerContext, env) => {
		const at = nodeLabel(node)
		refuseMisuse(cx, facts, at)
		const trace = traceOf(node, at)
		const outer = outerReads(node.source)
		if (outer.length > 0) {
			refuseStep("UnsupportedOperation", at, outerRefusal(outer))
		}
		const attached = attachmentRefusal(cx.dag, node)
		if (attached !== undefined) {
			refuseStep("UnsupportedOperation", at, attached)
		}
		const { projection } = trace
		for (const member of trace.chain) {
			if (facts.realization(member) === "distinct") {
				refuseStep(
					"UnsupportedOperation",
					at,
					`approximateNearest: the eligible universe below the ranking read without a set boundary of its own; ${member.id} owes a DISTINCT that would hide the vector column from the HNSW index`
				)
			}
		}
		const origin: NameOrigin = { kind: "node", node: trace.base.id }
		const queried = queryVectorSql(cx, env, trace.projection.input.id, trace.query, origin)
		const { fence, ordered, distance } = fenceOf(cx, env, trace, queried, at)
		const region = cx.withLowering(trace.base, () => fence).source(projection.input, env)
		const widened =
			region.item.kind === "derived"
				? carried(cx, region.item.query, ordered, distance, origin, new Map())
				: undefined
		if (widened === undefined || region.item.kind !== "derived") {
			return refuseStep(
				"UnsupportedOperation",
				at,
				`approximateNearest: the searched relation ${trace.relation} read through its ordered stream alone`
			)
		}
		const distanceColumn = widened.column
		const input: InputSource = {
			...region,
			item: derived(widened.query, region.item.alias, region.item.lateral),
			columns: [...region.columns, distanceColumn]
		}
		const scope = extendEnv(env, [[projection.input.id, input.map]])
		/** The stream's distance as the read above it holds it: a target and the order's first item. */
		const distanceAt = (): Expr => col(input.alias, distanceColumn)
		/**
		 * The projected terms by name: the heading of the search, of its source and of every filter and negation the
		 * trace passes is the projection's (valid DAG).
		 */
		const outputs = new Map<string, Expr>()
		for (const o of projection.out) {
			outputs.set(o.name, o.name === node.score ? distanceAt() : lowerExpr(cx, o.expr, scope))
		}
		const expr = (name: string): Expr => columnIn(outputs, name)
		const where = eligibility(cx, env, trace, outputs, at)
		const unique = uniqueSource(facts, node, [projection, ...trace.upper])
		const constant = new Set(
			projection.out.filter((o) => readsNoRelation(o.expr)).map((o) => o.name)
		)
		const ties = tieColumns(facts, node, unique, constant)
		/**
		 * By the distance, then the tie columns: a proved key's, whose values tell its rows apart, or, over the
		 * deduplicated facts, every column's, then each float's zero sign, a fact order (ir/compare.ts factOrderItems).
		 */
		const orderBy: ReadonlyArray<OrderItem> =
			unique === undefined
				? factOrderItems(
						[node.score, ...ties].map((name): FactOrderColumn => ({
							expr: expr(name),
							type: columnType(node.heading, name),
							direction: "asc"
						}))
					)
				: [asc(distanceAt()), ...ties.map((c) => asc(expr(c)))]
		certify(facts, node, unique === undefined ? "deduplicated" : "indexed")
		return {
			...select(
				unique === undefined
					? factSetCore(
							node.heading.map((c) => ({ target: target(expr(c.name)), type: c.type })),
							[input.item],
							conjunction(where)
						)
					: provedCore(
							"certified",
							isNonEmpty(node.heading)
								? mapNonEmpty(node.heading, (c) => target(expr(c.name)))
								: unitTargets,
							[input.item],
							conjunction(where)
						)
			),
			orderBy,
			limit: rowCount(cx.boundExpr(node.take))
		}
	}

/**
 * The anchors a keyed query vector reads (check/approximate/trace.ts Anchor), lowered as the parts of a subquery: each
 * anchor's source read as a derived table; its constants, and the rule's conjuncts that fix a variable it binds, as
 * conditions over its own columns; and each variable the vector reads as the column of its anchor that binds it, by
 * name.
 */
const anchorRows = (
	cx: LowerContext,
	env: Env,
	anchors: NonEmptyReadonlyArray<Anchor>
): {
	readonly from: NonEmptyReadonlyArray<FromSource>
	readonly where: ReadonlyArray<Expr>
	readonly columns: ReadonlyMap<string, Expr>
} => {
	const inner = cx.inSublink()
	const placed = mapNonEmpty(anchors, (anchor) => ({
		anchor,
		source: inner.source(anchor.occurrence.source, env)
	}))
	return {
		from: mapNonEmpty(placed, (p) => p.source.item),
		where: placed.flatMap(({ anchor, source }) => {
			/** The anchor's variables as its own columns: what a fixing conjunct reads of the filter's input. */
			const bound: ColumnMap = new Map(
				anchor.occurrence.bindings.map((b) => [b.var.name, columnIn(source.map, b.column)] as const)
			)
			return [
				...anchor.occurrence.constants.map((c) =>
					inner.equal(
						columnType(anchor.occurrence.source.heading, c.column),
						columnIn(source.map, c.column),
						lowerExpr(inner, c.expr, env)
					)
				),
				...anchor.conditions.map((f) =>
					lowerExpr(inner, f.conjunct, extendEnv(env, [[f.node, bound]]))
				)
			]
		}),
		columns: new Map(
			placed.flatMap(({ anchor, source }) =>
				anchor.reads.map((r) => [r.name, columnIn(source.map, r.column)] as const)
			)
		)
	}
}

/**
 * The query vector as the search reads it (fenceOf), one value per execution: a constant vector, its own expression
 * over `scope`, a placeholder or a literal; or a keyed one, the stored row of its anchors read by their keys
 * (check/approximate/trace.ts Anchor) as a query of one row and one column, `read`, its vector delivered as `column`:
 * `SELECT e.embedding FROM item_vector e WHERE e.item = $1`. The rule's region still matches the anchors, so an anchor
 * that holds no row leaves the region, and the search, empty; the fence reads the stream LATERAL to this row, so an
 * absent key leaves the stream unread. The anchors' variables are one value in every row of a region that holds any, so
 * the query's one row is every row's vector.
 */
type QueryVectorRead =
	| { readonly kind: "constant"; readonly vector: Expr }
	| { readonly kind: "keyed"; readonly read: OperandSelect; readonly column: string }

const queryVectorSql = (
	cx: LowerContext,
	env: Env,
	input: NodeId,
	query: QueryVector,
	origin: NameOrigin
): QueryVectorRead => {
	switch (query.kind) {
		case "constant":
			return { kind: "constant", vector: lowerExpr(cx, query.expr, env) }
		case "keyed": {
			const read = anchorRows(cx, env, query.anchors)
			const column = cx.supply.column(origin)
			return {
				kind: "keyed",
				read: provedSelect(
					"keyed",
					[
						targetAs(
							lowerExpr(cx.inSublink(), query.expr, extendEnv(env, [[input, read.columns]])),
							column
						)
					],
					read.from,
					conjunction(read.where)
				),
				column
			}
		}
	}
}

/**
 * The rule's filters and negations above its projection, bottom-up, as conditions of the search's own WHERE over the
 * projected terms `outputs`: a Filter's predicate, and a SemiJoin's EXISTS or an AntiJoin's NOT EXISTS over its right
 * side under its condition, as their lowering spells them (conservative/filter, conservative/semi-join/exists.ts
 * existenceOf).
 */
const eligibility = (
	cx: LowerContext,
	env: Env,
	trace: ApproximateTrace,
	outputs: ReadonlyMap<string, Expr>,
	at: string
): ReadonlyArray<Expr> => {
	const conditions: Array<Expr> = []
	let below: RelNode = trace.projection
	for (const u of [...trace.upper].toReversed()) {
		const scope = extendEnv(env, [[below.id, outputs]])
		if (u.kind !== "Filter" && cx.readsFeedback(u.right)) {
			refuseStep(
				"UnsupportedOperation",
				at,
				"approximateNearest: an eligible universe that reads no recursive feedback"
			)
		}
		if (u.kind === "Filter") {
			conditions.push(lowerExpr(cx, u.pred, scope))
		} else {
			/** The right side is lowered inside its EXISTS, under its condition over the projected terms. */
			const witness: Witness = (condition) => {
				const inside = cx.inSublink()
				const right = inside.source(u.right, scope)
				return simpleSelect(
					[target(lit.int(1, types.integer))],
					[right.item],
					conjunction(condition(inside, right.map, noPair))
				)
			}
			conditions.push(existenceOf(cx, env, u, outputs, witness))
		}
		below = u
	}
	return conditions
}
