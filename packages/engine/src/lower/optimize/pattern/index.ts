import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import type { VarId } from "#compiler/core/ids.ts"
import { localCertificate } from "#compiler/ir/certificate.ts"
import { columnReads, type ScalarExpr } from "#compiler/ir/expr.ts"
import type { Cell, EditRefs, KindOver, OccurrenceOver, VarDecl } from "#compiler/ir/rel.ts"
import { patternColumnsOf } from "#compiler/logical/join-condition.ts"
import { conjuncts } from "#compiler/logical/props.ts"
import { DagEditor, derivedMeta } from "#compiler/lower/optimize/demand/editor.ts"
import {
	type Potential,
	type RewriteCx,
	type Rule,
	rewritePass
} from "#compiler/lower/optimize/demand/frame.ts"
import { conjunction } from "#compiler/lower/optimize/simplify/boolean.ts"

const patternApartRule = "pattern.apart"

type Region = KindOver<"MatchRegion", EditRefs>
type Filter = KindOver<"Filter", EditRefs>
type Occurrence = OccurrenceOver<Cell, ScalarExpr, VarDecl>

/**
 * A filter that matches a relation parameter's patterns over a region with occurrences its pattern conjuncts read
 * nothing of (`own`, the region's own sources of the match, and `rest`): the filter's cell, the region's cell, the
 * input the filter reads it through (the region, or mark joins stacked over it, each delivering its left's columns
 * unchanged), and the pattern conjuncts and the other conjuncts of its predicate.
 */
interface Apart {
	readonly filter: Cell
	readonly node: Filter
	readonly region: Cell
	readonly shape: Region
	readonly patterns: ReadonlyArray<ScalarExpr>
	readonly kept: ReadonlyArray<ScalarExpr>
	readonly own: ReadonlyArray<Occurrence>
}

/**
 * The region a filter reads: its input, or the left of each mark join stacked over it, each read by its reader alone and
 * by no expression laterally, so the region's columns reach the filter unchanged under their names.
 */
const regionUnder = (cx: RewriteCx, input: Cell): Cell | undefined => {
	const node = input.current
	if (cx.cells.references(input) !== 1 || cx.cells.lateral(input) || cx.cells.feedback.has(input)) {
		return undefined
	}
	return node.kind === "MatchRegion"
		? input
		: node.kind === "MarkJoin"
			? regionUnder(cx, node.left)
			: undefined
}

/**
 * The pattern filter at `cell` read apart (Apart), where its match reads the region's own sources alone: every variable
 * its pattern conjuncts read is bound by an occurrence of the region, the occurrences binding them (`own`) are fewer
 * than the region's, one of them binds every pattern column the match reads (the list) and the list's rows drive every
 * other (drivenBy), they read nothing of the region (their sources uncorrelated, their constants reading no column),
 * and bind no variable the region correlates with an outer row. None otherwise.
 */
const apartAt = (cx: RewriteCx, cell: Cell): Apart | undefined => {
	const node = cell.current
	if (node.kind !== "Filter") {
		return undefined
	}
	const input = node.input
	const parts = conjuncts(node.pred)
	const patterns = parts.filter((c) => patternColumnsOf([c], input.id).length > 0)
	if (!isNonEmpty(patterns)) {
		return undefined
	}
	const region = regionUnder(cx, input)
	if (region?.current.kind !== "MatchRegion") {
		return undefined
	}
	const shape = region.current
	const read = new Set(
		columnReads(patterns).flatMap((ref) => (ref.node === input.id ? [ref.name] : []))
	)
	if (columnReads(patterns).some((ref) => ref.node !== input.id)) {
		return undefined
	}
	const own = shape.occurrences.filter((o) => o.bindings.some((b) => read.has(b.var.name)))
	const matched = new Set(patternColumnsOf(patterns, input.id))
	const [list, ...others] = own.filter((o) => o.bindings.some((b) => matched.has(b.var.name)))
	const bound = new Set(own.flatMap((o) => o.bindings.map((b) => b.var.name)))
	const correlated = new Set(shape.correlated.map((c) => c.var.id))
	return list !== undefined &&
		others.length === 0 &&
		drivenBy(list, own).length + 1 === own.length &&
		own.length < shape.occurrences.length &&
		[...read].every((name) => bound.has(name)) &&
		own.every(
			(o) =>
				!DagEditor.correlated(o.source) &&
				columnReads(o.constants.map((c) => c.expr)).length === 0 &&
				o.bindings.every((b) => !correlated.has(b.var.id))
		)
		? {
				filter: cell,
				node,
				region,
				shape,
				patterns,
				kept: parts.filter((c) => !patterns.includes(c)),
				own
			}
		: undefined
}

/**
 * The occurrences of `own` the list's rows drive: those that share a variable with the list (the one occurrence that
 * binds the pattern columns the match reads), and with those, each reached from the list's row through variables bound
 * in `own` alone. An occurrence the match reads that no such chain reaches is bound to its values by the region's
 * other sources (a version's bytes at the key's version, reached through the key's version row): read apart with the
 * list, it is read whole, every row of its source against every row of the list, so a filter whose match reads one is
 * read as it stands, at its region's rows.
 */
const drivenBy = (list: Occurrence, own: ReadonlyArray<Occurrence>): ReadonlyArray<Occurrence> => {
	const reached = new Set(list.bindings.map((b) => b.var.id))
	const driven = new Set<Occurrence>()
	for (let grew = true; grew;) {
		grew = false
		for (const o of own) {
			if (o === list || driven.has(o) || !o.bindings.some((b) => reached.has(b.var.id))) {
				continue
			}
			driven.add(o)
			for (const b of o.bindings) {
				reached.add(b.var.id)
			}
			grew = true
		}
	}
	return own.filter((o) => driven.has(o))
}

/**
 * The pattern filter read apart (pattern.apart): its match is a filter of its own over a region of the region's own
 * sources of it (`own`), and the region reads that filter's rows as one occurrence beside the rest, binding each of its
 * columns to the variable it stands for. The region's variables, equalities, correlations and heading are as they were,
 * and so its rows: sigma_p(O1 |><| ... |><| Ok) = sigma_p(O1 |><| ... |><| Oj) |><| Oj+1 |><| ... |><| Ok, for p reading
 * the variables O1 ... Oj bind alone.
 */
const readApart = (cx: RewriteCx, apart: Apart): boolean => {
	const ed: DagEditor = cx.editor
	const { shape } = apart
	const fresh = new Map<VarId, VarDecl>()
	for (const o of apart.own) {
		for (const b of o.bindings) {
			if (!fresh.has(b.var.id)) {
				fresh.set(b.var.id, { id: ed.freshVar(), name: b.var.name, type: b.var.type })
			}
		}
	}
	const freshOf = (v: VarDecl): VarDecl | undefined => fresh.get(v.id)
	const outer = shape.vars.filter((v) => fresh.has(v.id))
	const vars = outer.flatMap((v) => {
		const f = freshOf(v)
		return f === undefined ? [] : [f]
	})
	const heading = vars.map((v) => ({ name: v.name, type: v.type }))
	const inner = ed.add({
		kind: "MatchRegion",
		scope: ed.freshScope(),
		vars,
		occurrences: apart.own.map((o) => ({
			id: ed.freshOccurrence(),
			source: o.source,
			bindings: o.bindings.flatMap((b) => {
				const v = freshOf(b.var)
				return v === undefined ? [] : [{ column: b.column, var: v }]
			}),
			constants: o.constants
		})),
		equalities: shape.equalities.flatMap((e) => {
			const a = freshOf(e.a)
			const b = freshOf(e.b)
			return a === undefined || b === undefined ? [] : [{ a, b }]
		}),
		correlated: [],
		heading,
		meta: derivedMeta(shape.meta),
		loc: undefined
	})
	const from = apart.node.input.id
	const byName = new Map(heading.map((c) => [c.name, c] as const))
	const patterns = apart.patterns.map((p) =>
		ed.copyExpr(p, (ref) => {
			const col = ref.node === from ? byName.get(ref.name) : undefined
			return col === undefined ? undefined : ed.column(inner, col)
		})
	)
	const [first] = patterns
	if (first === undefined) {
		return false
	}
	const matched = ed.add({
		kind: "Filter",
		input: inner,
		pred: conjunction(ed, patterns, first),
		heading,
		meta: derivedMeta(shape.meta),
		loc: undefined
	})
	const own = new Set(apart.own.map((o) => o.id))
	ed.set(apart.region, {
		...shape,
		occurrences: [
			{
				id: ed.freshOccurrence(),
				source: matched,
				bindings: outer.map((v) => ({ column: v.name, var: v })),
				constants: []
			},
			...shape.occurrences.filter((o) => !own.has(o.id))
		]
	})
	const [kept] = apart.kept
	if (kept === undefined) {
		ed.redirect(apart.filter, apart.node.input)
	} else {
		ed.set(apart.filter, { ...apart.node, pred: conjunction(ed, apart.kept, kept) })
	}
	cx.certify(
		localCertificate(
			patternApartRule,
			[apart.filter.id, apart.region.id],
			[apart.region.id, inner.id, matched.id],
			[apart.region.id],
			shape.heading.map((c) => c.name)
		)
	)
	return true
}

const patternApart: Rule = {
	name: patternApartRule,
	at: (cell, cx) => {
		const apart = apartAt(cx, cell)
		return apart === undefined ? false : readApart(cx, apart)
	}
}

/**
 * The pattern filters some rewrite reads apart (apartAt): each rewrite moves one filter's match onto a region of its
 * own sources alone, which reads it apart no more, and leaves the filter none.
 */
const apartPotential: Potential = (cx) =>
	cx.cells.order.filter((cell) => apartAt(cx, cell) !== undefined).length

/**
 * The pattern pass (pattern.apart), after the lone factors.
 *
 * A filter that matches a relation parameter's patterns (Text.patternColumn) is lowered pattern by pattern, its input
 * sorted by the pattern behind an OFFSET and the match above the sort (lower/conservative/filter), so PostgreSQL
 * compiles each pattern once per call whatever the list's length (src/backend/utils/adt/regexp.c MAX_CACHED_RES). The
 * sort and the match then read whatever the filter's input is: over a region, every occurrence of it, each source the
 * match reads nothing of read at every row before any pattern rejects one. qti-pie's Timeback filterMetaPattern* read
 * every metadata string at a clause's path and probed LiveEntry at each, 11,195 probes at orgId for a pattern that
 * matches nothing. Read apart, the match is a filter of its own over the region's own sources of it, the clause rows and
 * the strings, and the region reads its rows beside the rest: each string is tested, and only a match is probed.
 * O(log n + p) tests for the p strings at the rows' paths, and a probe for each match.
 */
export const patternPass = rewritePass({
	name: "pattern",
	rules: [patternApart],
	potential: () => apartPotential
})
