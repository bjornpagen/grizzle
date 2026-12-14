import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import type { JustifiedKey } from "#compiler/analysis/physical/fds.ts"
import { keyAmong } from "#compiler/analysis/physical/props.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { VarId } from "#compiler/core/ids.ts"
import { certificate, nodePremises } from "#compiler/ir/certificate.ts"
import { type ColumnRef, columnReads, type ScalarExpr } from "#compiler/ir/expr.ts"
import type {
	Cell,
	EditNode,
	EditRefs,
	Heading,
	HeadingColumn,
	KindOver,
	OccurrenceOver,
	VarDecl
} from "#compiler/ir/rel.ts"
import { baseOf, type ScalarType, sameScalarType, textInfoBounds } from "#compiler/ir/scalar.ts"
import { columnIn } from "#compiler/lower/conservative/context.ts"
import { DagEditor, restrictMeta } from "#compiler/lower/optimize/demand/editor.ts"
import {
	type CellPhysical,
	overPhysical,
	type Potential,
	type RewriteCx,
	type Rule,
	rewritePass
} from "#compiler/lower/optimize/demand/frame.ts"
import { type RegionChain, regionChain } from "#compiler/lower/optimize/fuse/chain.ts"
import { carrierEquality } from "#compiler/scalar/compute/registry.ts"

const lateFetchRule = "R06.lateFetch"

/** A payload column worth fetching late: a vector, or text without a proved byte bound. */
const widePayload = (t: ScalarType): boolean => {
	const b = baseOf(t)
	return b.carrier === "vector" || (b.carrier === "text" && textInfoBounds(b.text) === undefined)
}

type Take = KindOver<"Take", EditRefs>
type Base = KindOver<"Base", EditRefs>
type Occurrence = OccurrenceOver<Cell, ScalarExpr, VarDecl>

/**
 * A column a constant of B's occurrence reads of a row of the take's region, another occurrence's or B's own, and the
 * narrow stage column that carries it: the fetch reads it of the narrow take's row, the stage row's own, so the
 * constant holds of the fetched row the value it held of the stage row.
 */
interface Carrier {
	readonly read: ColumnRef
	readonly carrier: FieldName
}

interface Plan {
	/** The take's cell, and the take it holds. */
	readonly take: Cell
	readonly takeNode: Take
	/**
	 * The occurrence of B the take's region reads, its source B's scan, and the scan it holds. The fetch reads B again
	 * under the occurrence's constants: they hold of the fetched row as of the stage row's, its key being the stage
	 * row's, so B's dependencies over the columns they fix hold where it reads B again.
	 */
	readonly occurrence: Occurrence
	readonly baseNode: Base
	/** Each column the occurrence's constants read, with the narrow stage column the fetch reads it at (Carrier). */
	readonly carriers: ReadonlyArray<Carrier>
	readonly key: JustifiedKey
	/** B's key columns, to the stage columns that carry them. */
	readonly keyColumns: ReadonlyArray<readonly [HeadingColumn, FieldName]>
	/** The fetched stage columns, to the B columns they copy. */
	readonly payload: ReadonlyArray<readonly [FieldName, FieldName]>
	/**
	 * B's other columns the narrow stage carries, to the stage columns that carry them: the fetched row's own, since its
	 * key is the stage row's, so the fetch binds them too and B's dependencies over them hold where it reads B again.
	 */
	readonly alsoCarried: ReadonlyArray<readonly [FieldName, FieldName]>
	readonly narrow: Heading
}

/** The columns a take's orders read. */
const orderedColumns = (take: Take): ReadonlySet<FieldName> =>
	new Set(take.orders.flatMap((o) => o.keys.map((k) => k.column)))

/**
 * The region chain a take's stage is, where its cells admit a late fetch: an uncorrelated take off every recursion's
 * feedback, over an uncorrelated chain whose heading carries a wide column outside the take's order and whose region
 * scans a stored relation, which every plan fetches from (lateFetchPlans).
 */
const lateFetchChain = (cx: RewriteCx, takeCell: Cell, take: Take): RegionChain | undefined => {
	if (
		take.correlation.length > 0 ||
		cx.cells.feedback.has(takeCell) ||
		DagEditor.correlated(take.input)
	) {
		return undefined
	}
	const chain = regionChain(take.input)
	if (chain === undefined) {
		return undefined
	}
	const ordered = orderedColumns(take)
	return take.input.current.heading.some((c) => widePayload(c.type) && !ordered.has(c.name)) &&
		chain.region.occurrences.some((o) => o.source.current.kind === "Base")
		? chain
		: undefined
}

/**
 * Each column the constants of `o`, an occurrence of the take's region, read (Carrier): an occurrence's source's, read
 * at the narrow stage column `carrierOf` gives of the variable that occurrence binds it to. None where a column one
 * reads is bound to no variable the narrow take carries: the fetch reads no row that holds it, and B read again without
 * the constant could lose a key of the take's rows the constant gave, one an order over the take may be completed over.
 */
const carriersOver = (
	region: KindOver<"MatchRegion", EditRefs>,
	o: Occurrence,
	carrierOf: (v: VarDecl) => FieldName | undefined
): ReadonlyArray<Carrier> | undefined => {
	const carriers: Array<Carrier> = []
	for (const read of columnReads(o.constants.map((k) => k.expr))) {
		const bound = region.occurrences
			.find((x) => x.source.id === read.node)
			?.bindings.find((b) => b.column === read.name)
		const carrier = bound === undefined ? undefined : carrierOf(bound.var)
		if (carrier === undefined) {
			return undefined
		}
		carriers.push({ read, carrier })
	}
	return carriers
}

/**
 * The variables of a take's region that the region relates to another column: one an equality states, or one more than
 * one binding binds. A plan fetches none of them (lateFetchPlans): the fetch binds a fetched variable to its column of
 * B alone, so a key of the take's rows that such a relation gave, one an order over the take may be completed over,
 * would be no key of the fetch; the narrow take carries each, and the relation with it.
 */
const relatedVars = (region: KindOver<"MatchRegion", EditRefs>): ReadonlySet<VarId> => {
	const related = new Set(region.equalities.flatMap((e) => [e.a.id, e.b.id]))
	const bound = new Set<VarId>()
	for (const b of region.occurrences.flatMap((x) => x.bindings)) {
		if (bound.has(b.var.id)) {
			related.add(b.var.id)
		}
		bound.add(b.var.id)
	}
	return related
}

/**
 * Every way to fetch payload late from one scanned relation of a take's chain (lateFetchChain), one plan per stored
 * occurrence with a key the stage carries and constants whose reads the narrow take carries (carriersOver), under
 * `physical`.
 */
const lateFetchPlans = (
	physical: CellPhysical,
	takeCell: Cell,
	take: Take,
	chain: RegionChain
): ReadonlyArray<Plan> => {
	const stage = take.input.current
	const region = chain.region
	const ordered = orderedColumns(take)
	/** Each stage column by the region variable it carries. */
	const columnsOf = new Map<VarId, Array<FieldName>>()
	for (const [col, v] of chain.columns) {
		columnsOf.getOrInsertComputed(v.id, () => []).push(col)
	}
	const related = relatedVars(region)
	/** For each stored occurrence, the plan of the one key the stage carries, when its payload is wide. */
	const plans: Array<Plan> = []
	for (const o of region.occurrences) {
		const base = o.source.current
		if (base.kind !== "Base") {
			continue
		}
		const bound = new Map<FieldName, VarDecl>()
		for (const b of o.bindings) {
			bound.getOrInsert(b.column, b.var)
		}
		/** The columns of the scan the stage carries, each with the stage column carrying it. */
		const carried = new Map<FieldName, readonly [HeadingColumn, FieldName]>()
		for (const c of base.heading) {
			const v = bound.get(c.name)
			const col = v === undefined ? undefined : columnsOf.get(v.id)?.[0]
			if (col !== undefined) {
				carried.set(c.name, [c, col])
			}
		}
		const props = physical.props(o.source)
		const narrowCarried = [...carried].flatMap(([name, [c]]) => (widePayload(c.type) ? [] : [name]))
		/**
		 * The key the narrow take sorts (keyAmong): one among the narrow carried columns, so every wide one is payload
		 * it fetches, and otherwise one among all of them, a wide key column then carried through the sort.
		 */
		const key = keyAmong(props, narrowCarried) ?? keyAmong(props, carried.keys())
		if (key === undefined) {
			continue
		}
		/** The stage columns that carry each column of the key. */
		const keyColumns = key.columns.map((k) =>
			defined(carried.get(k), "a key among the carried columns is carried")
		)
		/** The stage columns the occurrence's relation can deliver instead, outside the order and the key, each
		 * from a column of the same type no other fetched column copies; and whether one of them is wide. */
		const keyStage = new Set(keyColumns.map(([, c]) => c))
		const used = new Set(key.columns)
		const payload: Array<readonly [FieldName, FieldName]> = []
		let wide = false
		for (const col of stage.heading) {
			if (ordered.has(col.name) || keyStage.has(col.name)) {
				continue
			}
			const v = chain.columns.get(col.name)
			const source =
				v === undefined || related.has(v.id)
					? undefined
					: o.bindings.find((b) => b.var.id === v.id)?.column
			if (source === undefined || used.has(source)) {
				continue
			}
			if (!base.heading.some((c) => c.name === source && sameScalarType(c.type, col.type))) {
				continue
			}
			used.add(source)
			payload.push([col.name, source])
			if (widePayload(col.type)) {
				wide = true
			}
		}
		if (!wide) {
			continue
		}
		const fetched = new Set(payload.map(([c]) => c))
		const carriers = carriersOver(region, o, (v) =>
			columnsOf.get(v.id)?.find((c) => !fetched.has(c))
		)
		if (carriers === undefined) {
			continue
		}
		const alsoCarried = [...carried].flatMap(([name, [c, col]]) =>
			used.has(name) ||
			fetched.has(col) ||
			!stage.heading.some((h) => h.name === col && sameScalarType(h.type, c.type))
				? []
				: [[name, col] as const]
		)
		plans.push({
			take: takeCell,
			takeNode: take,
			occurrence: o,
			baseNode: base,
			carriers,
			key,
			keyColumns,
			payload,
			alsoCarried,
			narrow: stage.heading.filter((c) => !fetched.has(c.name))
		})
	}
	return plans
}

const fetch = (cx: RewriteCx, plan: Plan): void => {
	const ed: DagEditor = cx.editor
	const take = plan.takeNode
	const base = plan.baseNode
	const stage = take.input
	const narrow = ed.add({
		kind: "ProjectSet",
		input: stage,
		out: plan.narrow.map((c) => ({ name: c.name, expr: ed.column(stage, c) })),
		heading: plan.narrow,
		meta: restrictMeta(stage.current.meta, plan.narrow),
		loc: undefined
	})
	const selected = ed.add({
		kind: "Take",
		input: narrow,
		orders: take.orders,
		bound: take.bound,
		correlation: [],
		heading: plan.narrow,
		meta: restrictMeta(take.meta, plan.narrow),
		loc: undefined
	})
	const rescan = ed.rescan(base)
	/** A constant of the occurrence restated: each column it reads read of the narrow take's row (Carrier). */
	const restated = (expr: ScalarExpr): ScalarExpr =>
		ed.copyExpr(expr, (ref, e) =>
			ed.expr({
				kind: "column",
				column: {
					node: selected.id,
					name: defined(
						plan.carriers.find((c) => c.read.node === ref.node && c.read.name === ref.name),
						"every column the occurrence's constants read has its carrier"
					).carrier
				},
				args: [],
				type: e.type,
				nonNull: e.nonNull
			})
		)
	const vars = new Map<FieldName, VarDecl>(
		take.heading.map((c: HeadingColumn) => [
			c.name,
			{ id: ed.freshVar(), name: c.name, type: c.type }
		])
	)
	/** The plan's columns are the take's. */
	const varOf = (name: FieldName): VarDecl => columnIn(vars, name)
	const selectedOcc: Occurrence = {
		id: ed.freshOccurrence(),
		source: selected,
		bindings: plan.narrow.map((c) => ({ column: c.name, var: varOf(c.name) })),
		constants: []
	}
	const fetchOcc: Occurrence = {
		id: ed.freshOccurrence(),
		source: rescan,
		bindings: [
			...plan.keyColumns.map(([k, col]) => ({ column: k.name, var: varOf(col) })),
			...plan.payload.map(([col, source]) => ({ column: source, var: varOf(col) })),
			...plan.alsoCarried.map(([source, col]) => ({ column: source, var: varOf(col) }))
		],
		constants: plan.occurrence.constants.map((k) => ({ column: k.column, expr: restated(k.expr) }))
	}
	const region: EditNode = {
		kind: "MatchRegion",
		scope: ed.freshScope(),
		vars: [...vars.values()],
		occurrences: [selectedOcc, fetchOcc],
		equalities: [],
		correlated: [],
		heading: take.heading,
		meta: take.meta,
		loc: take.loc
	}
	ed.set(plan.take, region)
	const equality = plan.keyColumns.map(([k]) => carrierEquality(baseOf(k.type).carrier))
	cx.certify(
		certificate({
			rule: lateFetchRule,
			inputs: [plan.take.id, stage.id, plan.occurrence.source.id],
			outputs: [plan.take.id, narrow.id, selected.id, rescan.id],
			premises: [...plan.key.just.premises, ...nodePremises([stage.id])],
			context: plan.key.just.context,
			preservedHeading: take.heading.map((c) => c.name),
			equality,
			coercion: [],
			params: []
		})
	)
}

const lateFetch: Rule = {
	name: lateFetchRule,
	at: (cell, cx) => {
		const node = cell.current
		if (node.kind !== "Take") {
			return false
		}
		const chain = lateFetchChain(cx, cell, node)
		if (chain === undefined) {
			return false
		}
		return cx.cells.lateral(cell) || cx.cells.lateral(node.input)
			? false
			: overPhysical(({ physical }) => {
					const plan = lateFetchPlans(physical, cell, node, chain)[0]
					if (plan === undefined) {
						return false
					}
					fetch(cx, plan)
					return true
				})
	}
}

/**
 * The wide columns every take carries outside its order: each rewrite fetches one plan's columns, a wide one among them,
 * which leave the narrowed take.
 */
const lateFetchPotential: Potential = (cx) => {
	let count = 0
	for (const cell of cx.cells.order) {
		const node = cell.current
		if (node.kind !== "Take") {
			continue
		}
		const ordered = orderedColumns(node)
		count += node.heading.filter((c) => widePayload(c.type) && !ordered.has(c.name)).length
	}
	return count
}

/**
 * The R06 pass, under the compilation's catalog (PassContext), which backs B's keys.
 *
 * R06: delay expensive payload work explicitly when legal.
 *
 * Pattern: a bounded subset take(k) over a stage whose heading carries wide payload columns, large text or vectors,
 * that the order does not read, each a stored field of one scanned relation B whose key the stage also carries.
 * Sorting a narrow key is cheaper than carrying wide payload through the sort, so the take first selects
 * the narrow tuple, the key and the order tuple, and then fetches the remaining output through B's key in the same
 * statement, under the constants P's occurrence of B states:
 *
 *   take_k(P)  =  take_k(pi_N(P))  join  B  on B's key
 *
 * where the fetched payload W is every column of P's heading that the order does not read and that is a stored field
 * of B in the occurrence binding its key, its variable related to no other column (relatedVars), the wide ones and the
 * narrow ones beside them alike, and N is the rest of P's heading: B's key, the order tuple, the related columns and
 * the columns B does not store. The proof:
 *
 * - the selected key determines the entire result: every column of W is a stored field of B in the occurrence that
 *   binds B's key K, and K is a physical key of B, proved from admissible evidence in the artifact's context,
 *   so the B fact with a given K is unique and its payload is P's payload;
 * - projection equality is preserved and no new duplicate appears: two rows of P that agree on N agree on K and so on
 *   W, so pi_N is one-to-one on P and the first k of pi_N(P) under the completed order are exactly the first k of P;
 *   the order reads only N, so it orders both alike;
 * - no missing row from an evidence or visibility gap: the B fact a row of P came from is read again in the same
 *   statement, so in the same snapshot, never by a second network round trip, and the constants it met it meets
 *   again, so every key of P's that a constant gave, which an order over the take may cover, is a key of the fetch: a
 *   constant reading another occurrence's row reads the narrow take's column that carries the same value, and an
 *   occurrence with a constant reading a column the narrow take leaves out is fetched from by no plan;
 * - the fetch keeps every key of P's that an equality or a variable bound twice gave: a payload column's variable is
 *   bound once in P's region and equated to none (relatedVars), so each such relation is between columns N carries;
 * - nothing moves across the limit but plain stored columns: the payload is fetched, not computed.
 *
 * "Wide" is structural, fixed by the policy, never measured per query: a vector, or text with no proved byte bound
 * ("large text and vector payload"). The rewrite fires only when W holds a wide column, and then W takes
 * every fetchable column with it, since B's row is read by key anyway. A correlated take, one on a recursive step,
 * and a stage some expression reads laterally are refused.
 *
 * Potential: the wide columns every take carries outside its order, at most its takes' heading widths. Each rewrite
 * replaces one take by a narrowed take over the same order that carries fewer, since the fetched columns hold a wide
 * one, and changes no other take's heading. Counting only fetchable columns would not do: the fetch region the rewrite leaves is a region chain,
 * so a take over the rewritten one, which had nothing to fetch through a take, now can.
 */
export const lateFetchPass = rewritePass({
	name: "lateFetch",
	rules: [lateFetch],
	potential: () => lateFetchPotential
})
