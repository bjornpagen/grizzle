import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { keyedBy } from "#compiler/analysis/physical/props.ts"
import type { VarId } from "#compiler/core/ids.ts"
import { localCertificate } from "#compiler/ir/certificate.ts"
import { columnReads, type ScalarExpr } from "#compiler/ir/expr.ts"
import type { Cell, EditRefs, KindOver, OccurrenceOver, VarDecl } from "#compiler/ir/rel.ts"
import { baseOf, fewValued } from "#compiler/ir/scalar.ts"
import { patternColumnsOf } from "#compiler/logical/join-condition.ts"
import { conjuncts } from "#compiler/logical/props.ts"
import { DagEditor, derivedMeta } from "#compiler/lower/optimize/demand/editor.ts"
import {
	type CellPhysical,
	overPhysical,
	type Potential,
	type RewriteCx,
	type Rule,
	rewritePass
} from "#compiler/lower/optimize/demand/frame.ts"
import { conjunction } from "#compiler/lower/optimize/simplify/boolean.ts"
import { readReach } from "#compiler/sql/read-reach.ts"

const patternApartRule = "pattern.apart"

type Region = KindOver<"MatchRegion", EditRefs>
type Filter = KindOver<"Filter", EditRefs>
type Occurrence = OccurrenceOver<Cell, ScalarExpr, VarDecl>

/**
 * A filter that matches a relation parameter's patterns over a region, its match readable apart (shapedAt): the
 * filter's cell, the region's cell, the input the filter reads it through (the region, or mark joins stacked over it,
 * each delivering its left's columns unchanged), the pattern conjuncts and the other conjuncts of its predicate, the one
 * occurrence that holds the list (`list`, binding every pattern column the conjuncts match) and the region's occurrences
 * the conjuncts read (`own`, the list among them).
 */
interface Shaped {
	readonly filter: Cell
	readonly node: Filter
	readonly region: Cell
	readonly shape: Region
	readonly patterns: ReadonlyArray<ScalarExpr>
	readonly kept: ReadonlyArray<ScalarExpr>
	readonly list: Occurrence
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
 * The pattern filter at `cell` whose match may be read apart (Shaped), where it reads the region's own sources alone:
 * every variable its pattern conjuncts read is bound by an occurrence of the region, one occurrence binds every pattern
 * column they match (the list), the occurrences they read (`own`) are fewer than the region's, read nothing of it
 * (their sources uncorrelated, their constants reading no column) and bind no variable it correlates with an outer
 * row. None otherwise.
 */
const shapedAt = (cx: RewriteCx, cell: Cell): Shaped | undefined => {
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
	if (columnReads(patterns).some((ref) => ref.node !== input.id)) {
		return undefined
	}
	const read = new Set(columnReads(patterns).map((ref) => ref.name))
	const matched = new Set(patternColumnsOf(patterns, input.id))
	const own = shape.occurrences.filter((o) => o.bindings.some((b) => read.has(b.var.name)))
	const [list, ...others] = own.filter((o) => o.bindings.some((b) => matched.has(b.var.name)))
	const bound = new Set(own.flatMap((o) => o.bindings.map((b) => b.var.name)))
	const correlated = new Set(shape.correlated.map((c) => c.var.id))
	if (
		list === undefined ||
		others.length > 0 ||
		own.length === shape.occurrences.length ||
		![...read].every((name) => bound.has(name)) ||
		!own.every(
			(o) =>
				!DagEditor.correlated(o.source) &&
				columnReads(o.constants.map((c) => c.expr)).length === 0 &&
				o.bindings.every((b) => !correlated.has(b.var.id))
		)
	) {
		return undefined
	}
	return {
		filter: cell,
		node,
		region,
		shape,
		patterns,
		kept: parts.filter((c) => !patterns.includes(c)),
		list,
		own
	}
}

/**
 * Whether the list's rows drive every occurrence but the list that the shaped filter `s`'s match reads (drivenBy), so
 * its match is read apart; else its match reads a source the key's chain binds, and it is read as it stands.
 */
const drivesOwn = (physical: CellPhysical, s: Shaped): boolean =>
	drivenBy(physical, s.list, s.own).length + 1 === s.own.length

/**
 * The occurrences of `own` the list's rows drive: each whose columns the variables reached from the list's row bind,
 * beside its constants, reach its source at a key or at many values (sql/read-reach.ts Reach, the Binder's judgement of
 * a read's equalities: a read sought by a unique key or by the range of an index at a column of many values), and with
 * those, each such occurrence reached through the variables a driven one binds. An occurrence those variables reach at
 * few values alone (a code, a boolean: a share of its source no index bounds) or not at all is bound to its values by
 * the region's other sources (a version's bytes at the key's version, reached through the key's version row): read
 * apart with the list, it would be read whole, every row of its source against every row of the list, so a filter whose
 * match reads one is read as it stands, at its region's rows, in the key's chain.
 */
const drivenBy = (
	physical: CellPhysical,
	list: Occurrence,
	own: ReadonlyArray<Occurrence>
): ReadonlyArray<Occurrence> => {
	const reached = new Set(list.bindings.map((b) => b.var.id))
	const driven = new Set<Occurrence>()
	const drives = (o: Occurrence): boolean => {
		const bound = o.bindings.filter((b) => reached.has(b.var.id))
		const columns = [...bound.map((b) => b.column), ...o.constants.map((c) => c.column)]
		return (
			isNonEmpty(bound) &&
			readReach(
				keyedBy(physical.props(o.source), columns)?.just.outer.length === 0,
				bound.map((b) => (fewValued[baseOf(b.var.type).carrier] ? "few" : "many"))
			) !== "few"
		)
	}
	for (let grew = true; grew;) {
		grew = false
		for (const o of own) {
			if (o === list || driven.has(o) || !drives(o)) {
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
const readApart = (cx: RewriteCx, apart: Shaped): boolean => {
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
		const shaped = shapedAt(cx, cell)
		return shaped === undefined
			? false
			: overPhysical(({ physical }) => {
					return drivesOwn(physical, shaped) && readApart(cx, shaped)
				})
	}
}

/**
 * The pattern filters whose match may be read apart (shapedAt): each rewrite moves one filter's match onto a region of
 * its own sources alone, which reads it apart no more, and leaves the filter none.
 */
const apartPotential: Potential = (cx) =>
	cx.cells.order.filter((cell) => shapedAt(cx, cell) !== undefined).length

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
