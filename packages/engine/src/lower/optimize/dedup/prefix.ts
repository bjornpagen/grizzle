import { analyzeDemand } from "#compiler/analysis/demand/demand.ts"
import { analyzePhysical, unplaced } from "#compiler/analysis/physical/analyze.ts"
import type { JustifiedKey } from "#compiler/analysis/physical/fds.ts"
import { deliversSet, keyAmong } from "#compiler/analysis/physical/props.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { NodeId, VarId } from "#compiler/core/ids.ts"
import { certificate, nodePremises } from "#compiler/ir/certificate.ts"
import { columnReads, type ScalarExpr } from "#compiler/ir/expr.ts"
import type {
	Cell,
	EditRefs,
	Heading,
	KindOver,
	OccurrenceOver,
	VarDecl
} from "#compiler/ir/rel.ts"
import { baseOf } from "#compiler/ir/scalar.ts"
import { DagEditor, restrictMeta } from "#compiler/lower/optimize/demand/editor.ts"
import {
	overPhysical,
	type CellPhysical,
	type PhysicalAnalyses,
	type Potential,
	type RewriteCx,
	type Rule,
	rewritePass
} from "#compiler/lower/optimize/demand/frame.ts"
import { prunePinned } from "#compiler/lower/optimize/prune/index.ts"
import { carrierEquality } from "#compiler/scalar/compute/registry.ts"

const distinctPrefixRule = "dedup.distinctPrefix"

type Region = KindOver<"MatchRegion", EditRefs>
type Occurrence = OccurrenceOver<Cell, ScalarExpr, VarDecl>

/**
 * A tail occurrence of a region: a stored relation read at a key whose every column a constant of no local read holds or
 * a variable the prefix binds (`at`), every other column it binds a variable no other occurrence binds, which the
 * region's heading delivers (`payload`): one row of it at most for each value of the prefix's variables it is read at.
 */
interface Tail {
	readonly occurrence: Occurrence
	readonly key: JustifiedKey
	/** Each key column bound to a variable of the prefix, and that variable. */
	readonly at: ReadonlyArray<{ readonly column: FieldName; readonly var: VarDecl }>
	/** Each column bound to a variable the tail alone binds, which the heading delivers. */
	readonly payload: ReadonlyArray<{ readonly column: FieldName; readonly var: VarDecl }>
}

interface Split {
	readonly prefix: ReadonlyArray<Occurrence>
	readonly tails: ReadonlyArray<Tail>
	/** The prefix's variables the tails are read at or a reader demands of the region, in the region's order: K. */
	readonly kept: ReadonlyArray<VarDecl>
	/** The prefix's variables: every variable of the region but the tails' payloads. */
	readonly prefixVars: ReadonlyArray<VarDecl>
	/** The region's heading the split delivers: K's columns and the payloads', the rest of it no reader demands. */
	readonly heading: Heading
}

/** Whether `expr` reads a column of a node among `local`. */
const readsAny = (exprs: ReadonlyArray<ScalarExpr>, local: ReadonlySet<NodeId>): boolean =>
	columnReads(exprs).some((c) => local.has(c.node))

/**
 * How `region` splits into a prefix and its keyed tails (Tail), under `physical`, its readers demanding `demanded` of
 * it; undefined where it does not: a region of one occurrence, one some correlation, constant or source reads a column
 * of the region's own or of a tail's through, one whose variable a tail and an equality or correlation both name, or
 * one with no tail, and one whose K determines every variable of its prefix in the region's dependencies: no two rows
 * of the prefix share a K value but by the repeats of an occurrence that binds no variable (a guard, which the
 * existence pass makes a test of each row, R02), so a grouping by K would merge nothing. A tail's payload is the variables it alone binds, every one of them delivered by the region; its
 * key columns are those of its other variables, each bound by an occurrence of the prefix, and its constants. Tails
 * are found by dropping, to a fixed point, each candidate whose variables some other candidate alone binds beside it:
 * a dropped candidate joins the prefix, which only binds more.
 */
const splitOf = (
	cell: Cell,
	region: Region,
	physical: CellPhysical,
	demanded: ReadonlySet<FieldName>
): Split | undefined => {
	const local = new Set<NodeId>([cell.id, ...region.occurrences.map((o) => o.source.id)])
	if (
		readsAny(
			region.correlated.map((c) => c.expr),
			local
		) ||
		region.occurrences.some((o) => DagEditor.correlated(o.source))
	) {
		return undefined
	}
	/** The occurrences that bind each variable. */
	const binders = new Map<VarId, Set<Occurrence>>()
	for (const o of region.occurrences) {
		for (const b of o.bindings) {
			binders.getOrInsertComputed(b.var.id, () => new Set()).add(o)
		}
	}
	const related = new Set<VarId>([
		...region.equalities.flatMap((e) => [e.a.id, e.b.id]),
		...region.correlated.map((c) => c.var.id)
	])
	const delivered = new Set(region.heading.map((c) => c.name))
	/** A variable `o` alone binds, once, which nothing relates to another. */
	const ownTo = (o: Occurrence, id: VarId): boolean =>
		binders.get(id)?.size === 1 &&
		!related.has(id) &&
		o.bindings.filter((b) => b.var.id === id).length === 1
	/** The tail `o` is, beside the prefix `prefix`: undefined where it is none. */
	const tailOf = (o: Occurrence, prefix: ReadonlySet<Occurrence>): Tail | undefined => {
		const payload = o.bindings.filter((b) => ownTo(o, b.var.id))
		const at = o.bindings.filter((b) => !ownTo(o, b.var.id))
		if (
			payload.length === 0 ||
			!payload.every((b) => delivered.has(b.var.name)) ||
			!at.every(
				(b) =>
					!related.has(b.var.id) &&
					[...(binders.get(b.var.id) ?? [])].some((x) => x !== o && prefix.has(x))
			)
		) {
			return undefined
		}
		const key = keyAmong(physical.props(o.source), [
			...at.map((b) => b.column),
			...o.constants.map((k) => k.column)
		])
		return key === undefined ? undefined : { occurrence: o, key, at, payload }
	}
	let candidates = region.occurrences.filter(
		(o) =>
			o.source.current.kind === "Base" &&
			!readsAny(
				o.constants.map((k) => k.expr),
				local
			) &&
			o.bindings.some((b) => ownTo(o, b.var.id))
	)
	let tails: ReadonlyArray<Tail> = []
	for (;;) {
		const tailSet = new Set(candidates)
		const prefix = new Set(region.occurrences.filter((o) => !tailSet.has(o)))
		tails = candidates.flatMap((o) => {
			const t = tailOf(o, prefix)
			return t === undefined ? [] : [t]
		})
		if (tails.length === candidates.length) {
			break
		}
		candidates = tails.map((t) => t.occurrence)
	}
	if (tails.length === 0 || tails.length === region.occurrences.length) {
		return undefined
	}
	const tailSet = new Set(candidates)
	const prefix = region.occurrences.filter((o) => !tailSet.has(o))
	const payloadIds = new Set(tails.flatMap((t) => t.payload.map((b) => b.var.id)))
	const prefixVars = region.vars.filter((v) => !payloadIds.has(v.id))
	const readAt = new Set(tails.flatMap((t) => t.at.map((b) => b.var.id)))
	const kept = prefixVars.filter((v) => readAt.has(v.id) || demanded.has(v.name))
	const determined = physical.props(cell).plain.closure(kept.map((v) => v.name)).columns
	if (prefixVars.every((v) => determined.has(v.name))) {
		return undefined
	}
	const payloadNames = new Set(tails.flatMap((t) => t.payload.map((b) => b.var.name)))
	const keptNames = new Set(kept.map((v) => v.name))
	return {
		prefix,
		tails,
		kept,
		prefixVars,
		heading: region.heading.filter((c) => keptNames.has(c.name) || payloadNames.has(c.name))
	}
}

/**
 * Whether a placement owes `cell`'s region a duplicate elimination: its rows reach a consumer that observes repeats
 * through preserving ones, and nothing proves them a set (analysis/physical): a region whose rows are a set, or no
 * consumer counts, is left as it stands.
 */
const owed = (cell: Cell, analyses: PhysicalAnalyses, cx: RewriteCx): boolean => {
	const node = analyses.dag.node(cell)
	const a = analyzePhysical(analyses.dag.dag, {
		context: cx.ctx.evidenceContext,
		catalog: cx.ctx.catalog,
		realization: unplaced,
		roots: "result"
	})
	const of = a.of(node)
	return of.observed && !deliversSet(of.props)
}

/**
 * The region split (Split): its prefix read as a region of its own whose heading is K, the prefix's variables the tails
 * are read at or the region's readers demand, grouped by K with no aggregate, a set of K's values by construction (a
 * Group is unique by its grouping key); the region then reads that set and each tail at its key, so its rows are each
 * K value once with the tails' rows there. The region keeps its cell, its variables K and the payloads, and its heading
 * narrowed to them.
 */
const split = (cx: RewriteCx, cell: Cell, region: Region, s: Split): void => {
	const ed = cx.editor
	/** The prefix's variables again, each under a fresh identity in the prefix's own region. */
	const own = new Map<VarId, VarDecl>(
		s.prefixVars.map((v) => [v.id, { id: ed.freshVar(), name: v.name, type: v.type }])
	)
	const ownOf = (v: VarDecl): VarDecl => own.get(v.id) ?? v
	const keptHeading: Heading = s.kept.map((v) => ({ name: v.name, type: v.type }))
	const prefix = ed.add({
		kind: "MatchRegion",
		scope: ed.freshScope(),
		vars: [...own.values()],
		occurrences: s.prefix.map((o) => ({
			id: ed.freshOccurrence(),
			source: o.source,
			bindings: o.bindings.map((b) => ({ column: b.column, var: ownOf(b.var) })),
			constants: o.constants
		})),
		equalities: region.equalities.map((e) => ({ a: ownOf(e.a), b: ownOf(e.b) })),
		correlated: region.correlated.map((c) => ({ var: ownOf(c.var), expr: c.expr })),
		heading: keptHeading,
		meta: restrictMeta(region.meta, keptHeading),
		loc: region.loc
	})
	const keys = s.kept.map((v) => v.name)
	const distinct = ed.add({
		kind: "Group",
		input: prefix,
		bound: { columns: keys, keyed: [], repeats: [] },
		over: { kind: "groups" },
		keys,
		aggs: [],
		heading: keptHeading,
		meta: restrictMeta(region.meta, keptHeading),
		loc: region.loc
	})
	const payload = s.tails.flatMap((t) => t.payload.map((b) => b.var))
	ed.set(cell, {
		kind: "MatchRegion",
		scope: ed.freshScope(),
		vars: [...s.kept, ...payload],
		occurrences: [
			{
				id: ed.freshOccurrence(),
				source: distinct,
				bindings: s.kept.map((v) => ({ column: v.name, var: v })),
				constants: []
			},
			...s.tails.map((t) => t.occurrence)
		],
		equalities: [],
		correlated: [],
		heading: s.heading,
		meta: restrictMeta(region.meta, s.heading),
		loc: region.loc
	})
	narrowReaders(cx, cell, new Set(s.heading.map((c) => c.name)))
	cx.certify(
		certificate({
			rule: distinctPrefixRule,
			inputs: [cell.id, ...region.occurrences.map((o) => o.source.id)],
			outputs: [cell.id, prefix.id, distinct.id],
			premises: [
				...s.tails.flatMap((t) => t.key.just.premises),
				...nodePremises(s.tails.map((t) => t.occurrence.source.id))
			],
			context: s.tails[0]?.key.just.context ?? region.meta.context,
			preservedHeading: region.heading.map((c) => c.name),
			equality: s.tails.flatMap((t) =>
				t.at.map((b) => carrierEquality(baseOf(b.var.type).carrier))
			),
			coercion: [],
			params: []
		})
	)
}

/**
 * Each reader that delivers `cell`'s rows with their columns, a filter's, a step's, a semi-, anti- or mark-join's left,
 * narrowed to the columns `cell` now delivers (`kept`), and each of its own such readers so in turn: no reader demanded
 * the columns the split left out (splitOf), so only the headings that carried them change.
 */
const narrowReaders = (cx: RewriteCx, cell: Cell, kept: ReadonlySet<FieldName>): void => {
	for (const reader of new Set(cx.cells.readers(cell))) {
		const node = reader.current
		const passes =
			node.kind === "Filter" || node.kind === "Step"
				? node.input === cell
				: node.kind === "SemiJoin" || node.kind === "AntiJoin" || node.kind === "MarkJoin"
					? node.left === cell
					: false
		if (!passes || node.heading.every((c) => kept.has(c.name) || isMark(node, c.name))) {
			continue
		}
		const heading = node.heading.filter((c) => kept.has(c.name) || isMark(node, c.name))
		cx.editor.set(reader, { ...node, heading, meta: restrictMeta(node.meta, heading) })
		narrowReaders(cx, reader, new Set(heading.map((c) => c.name)))
	}
}

/** Whether `name` is the mark a mark-join makes, which it delivers beside its left's columns. */
const isMark = (node: Cell["current"], name: FieldName): boolean =>
	node.kind === "MarkJoin" && node.mark === name

const distinctPrefix: Rule = {
	name: distinctPrefixRule,
	at: (cell, cx) => {
		const node = cell.current
		if (
			node.kind !== "MatchRegion" ||
			node.occurrences.length < 2 ||
			node.occurrences.some(readsDistinct) ||
			cx.cells.lateral(cell)
		) {
			return false
		}
		const pinned = prunePinned(cx)
		return overPhysical((analyses) => {
			const demanded = analyzeDemand(analyses.dag.dag, (n) => pinned.has(n.id)).demanded(
				analyses.dag.node(cell)
			)
			const s = splitOf(cell, node, analyses.physical, demanded)
			if (s === undefined || !owed(cell, analyses, cx)) {
				return false
			}
			split(cx, cell, node, s)
			return true
		})
	}
}

/** Whether an occurrence reads a key-only grouping: a set of its keys' values, a distinct prefix a split made. */
const readsDistinct = (o: { readonly source: Cell }): boolean => {
	const node = o.source.current
	return node.kind === "Group" && node.aggs.length === 0
}

/**
 * The stored occurrences of every region of more than one occurrence that reads no key-only grouping (readsDistinct): a
 * split leaves its region reading one, and its prefix region the prefix's occurrences alone, so each split lowers the
 * count by its tails at least; a region already reading one is never split (distinctPrefix).
 */
const storedOccurrences: Potential = (cx) => {
	let count = 0
	for (const cell of cx.cells.order) {
		const node = cell.current
		if (
			node.kind === "MatchRegion" &&
			node.occurrences.length > 1 &&
			!node.occurrences.some(readsDistinct)
		) {
			count += node.occurrences.filter((o) => o.source.current.kind === "Base").length
		}
	}
	return count
}

/**
 * The distinct prefix of a region whose duplicate elimination is owed (dedup.distinctPrefix).
 *
 * Pattern: a region R = A ⋈ B whose rows a consumer observes repeats of and nothing proves a set (analysis/physical),
 * where every occurrence of B reads a stored relation at a key bound by the variables of A and by constants, at least one
 * variable and no constants alone, binds no other column of A's, and binds otherwise only variables no other occurrence
 * binds, which R's heading delivers (its payload); K is A's variables B is read at and those R's readers demand, and K
 * does not determine every variable of A (fds.ts closure over R's dependencies): some two rows of A agree on K, which
 * the grouping merges:
 *
 *   δ(π_H(A ⋈ B))  =  π_H(γ_K(π_K(A)) ⋈ B)
 *
 * γ_K a grouping by K with no aggregate, the set of K's values. The proof: each row of B is read at a key K fixes, so B
 * adds at most one row to each K value (its key, proved from admissible evidence in the artifact's context); R's heading
 * is a function of K and B's row, so two rows of A that agree on K give the same row of R, and two that differ on K
 * give different rows of R, K being in its heading or read at B's key: the distinct K values of A, each joined to its B
 * row, are exactly R's distinct rows, none repeated. A row of A with no B row at its K gives no row on either side. R so
 * split is a set by its keys (the grouping's K and B's key at K), so no DISTINCT is placed over it, and every probe of B
 * and every test of R's rows above it runs once a K value, where they ran once a row of A before R's DISTINCT: qti-pie's
 * item facet counts read 34,931 references of 7,606 items, each item's LiveEntry row and each clause's test once a
 * reference. A region already reading a key-only grouping is never split again (readsDistinct).
 *
 * Potential: the stored occurrences of the regions of more than one occurrence that read no key-only grouping
 * (storedOccurrences).
 */
export const distinctPrefixPass = rewritePass({
	name: "distinctPrefix",
	rules: [distinctPrefix],
	potential: () => storedOccurrences
})
