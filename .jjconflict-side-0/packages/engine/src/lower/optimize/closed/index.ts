import { isNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { NodeId } from "#compiler/core/ids.ts"
import { certificate, nodePremises } from "#compiler/ir/certificate.ts"
import type { ClosedEvidence } from "#compiler/ir/evidence.ts"
import {
	columnReads,
	type OpId,
	type ScalarExpr,
	storedColumn,
	type TypedLiteral
} from "#compiler/ir/expr.ts"
import {
	type Cell,
	closedCell,
	type EditRefs,
	type KindOver,
	type OccurrenceOver,
	type VarDecl
} from "#compiler/ir/rel.ts"
import { baseOf, type ScalarType, sameScalarType } from "#compiler/ir/scalar.ts"
import { DagEditor, derivedMeta, widenedHeading } from "#compiler/lower/optimize/demand/editor.ts"
import {
	type Potential,
	type RewriteCx,
	rewritePass,
	type Rule
} from "#compiler/lower/optimize/demand/frame.ts"
import { carrierEquality } from "#compiler/scalar/compute/registry.ts"
import { plainType } from "#compiler/scalar/native.ts"

const membershipRule = "R07.closedMembership"

type Region = KindOver<"MatchRegion", EditRefs>
type Occurrence = OccurrenceOver<Cell, ScalarExpr, VarDecl>

/** A key column's value where the occurrence reads it: a variable another occurrence binds, or a constant. */
type KeyValue =
	| { readonly kind: "var"; readonly var: VarDecl }
	| { readonly kind: "constant"; readonly expr: ScalarExpr }

/**
 * A membership-only occurrence of a declared closed relation: the relation's evidence, and each key column's value in
 * key order.
 */
interface Membership {
	readonly occurrence: Occurrence
	readonly relation: string
	readonly evidence: ClosedEvidence
	readonly key: NonEmptyReadonlyArray<KeyValue>
	/** The relation's facts, each a row of its heading, its key first. */
	readonly facts: ReadonlyArray<ReadonlyArray<TypedLiteral>>
}

/**
 * The value an occurrence gives the key column `column`: its one variable, bound by an occurrence of `elsewhere`, or
 * its one constant, a literal or parameter expression that reads no column; undefined for anything else, a column
 * left free (an existential over it), bound to two variables, or both bound and fixed, since dropping the occurrence
 * would drop the equality or the witness it states.
 */
const keyValue = (
	o: Occurrence,
	column: string,
	elsewhere: ReadonlySet<string>
): KeyValue | undefined => {
	const bound = o.bindings.filter((b) => b.column === column)
	const fixed = o.constants.filter((c) => c.column === column)
	const [binding] = bound
	const [constant] = fixed
	if (bound.length === 1 && fixed.length === 0 && binding !== undefined) {
		return elsewhere.has(binding.var.id) ? { kind: "var", var: binding.var } : undefined
	}
	if (fixed.length === 1 && bound.length === 0 && constant !== undefined) {
		return columnReads([constant.expr]).length === 0
			? { kind: "constant", expr: constant.expr }
			: undefined
	}
	return undefined
}

/** The type a key column's value has where the predicate reads it. */
const valueType = (value: KeyValue): ScalarType =>
	value.kind === "var" ? value.var.type : value.expr.type

/**
 * The occurrence `o` of the region `region` as a membership test of a declared closed relation, or undefined where
 * it is none. It is one when:
 *
 * - its source is a Closed node that carries a declared closed relation's name, with that relation's heading and its
 *   count of facts: it holds every fact the relation declares, since the simplifier names each relation it narrows
 *   otherwise (simplify/rules.ts narrowedClosedName), and so do the relation's installed codes;
 * - it reads every key column, each as one variable another occurrence of the region binds that is no correlated
 *   source (one whose subtree reads outside itself may read the very variable it binds, so it cannot stand in for the
 *   closed occurrence, whose removal would leave that source waiting on itself), or as one constant that reads no
 *   column, each typed by its key column's type, so its code is one the column's roster holds and every digit of the
 *   key's mixed-radix index is below its radix;
 * - it reads no payload column: it neither binds nor fixes one.
 */
const membershipOf = (cx: RewriteCx, region: Region, o: Occurrence): Membership | undefined => {
	const source = o.source.current
	if (source.kind !== "Closed") {
		return undefined
	}
	const evidence = cx.ctx.catalog.closed(source.closed)
	const declared = evidence === undefined ? [] : [...evidence.key, ...evidence.payload]
	if (
		evidence === undefined ||
		source.rows.length !== evidence.facts ||
		source.heading.length !== declared.length ||
		!source.heading.every((c, i) => c.name === declared[i])
	) {
		return undefined
	}
	if (
		o.bindings.some((b) => !evidence.key.includes(b.column)) ||
		o.constants.some((c) => !evidence.key.includes(c.column))
	) {
		return undefined
	}
	const others = region.occurrences.filter((x) => x.id !== o.id && !DagEditor.correlated(x.source))
	const elsewhere = new Set(others.flatMap((x) => x.bindings.map((b) => b.var.id)))
	const key: Array<KeyValue> = []
	for (const column of source.heading.slice(0, evidence.key.length)) {
		const value = keyValue(o, column.name, elsewhere)
		if (value === undefined || !sameScalarType(baseOf(valueType(value)), baseOf(column.type))) {
			return undefined
		}
		key.push(value)
	}
	return isNonEmpty(key)
		? { occurrence: o, relation: source.closed, evidence, key, facts: source.rows }
		: undefined
}

/**
 * The membership-only closed occurrences of the region `cell` holds as its cells say, which no expression's lateral
 * read may name.
 */
const shapedMemberships = (
	cx: RewriteCx,
	cell: Cell,
	region: Region
): ReadonlyArray<Membership> => {
	if (region.occurrences.length < 2 || cx.cells.feedback.has(cell)) {
		return []
	}
	return region.occurrences.flatMap((o) => {
		const m = membershipOf(cx, region, o)
		return m === undefined ? [] : [m]
	})
}

/**
 * A reference to the region's column for `v`, typed as the variable; the region delivers it, widened if need be,
 * before the predicate is placed over it.
 */
const varRef = (ed: DagEditor, region: Cell, v: VarDecl): ScalarExpr =>
	ed.expr(storedColumn(region.id, v.name, v.type))

/**
 * The predicate a closed relation's membership of more than one fact stands for, over the region's own columns: the
 * membership test of the key, one binary search of its installed codes (closedHas).
 */
const predicateOf = (ed: DagEditor, region: Cell, m: Membership): ScalarExpr => {
	const [first, ...rest] = m.key
	const arg = (value: KeyValue): ScalarExpr =>
		value.kind === "var" ? varRef(ed, region, value.var) : value.expr
	return ed.expr({
		kind: "closedHas",
		relation: m.relation,
		args: [arg(first), ...rest.map(arg)],
		type: plainType("bool"),
		nonNull: "strict"
	})
}

/** The code equality each key column's join compared by, which the membership test stands for. */
const equalityOf = (m: Membership): ReadonlyArray<OpId> =>
	[...new Set(m.key.map((value) => baseOf(valueType(value)).carrier))].map(carrierEquality)

/** The R07 rule over a declared closed relation's installed constants. */
const membershipRuleOf: Rule = {
	name: membershipRule,
	at: (cell, cx) => {
		const region = cell.current
		if (region.kind !== "MatchRegion") {
			return false
		}
		const m = shapedMemberships(cx, cell, region).find(
			(x) => !cx.cells.lateral(x.occurrence.source)
		)
		if (m === undefined) {
			return false
		}
		return rewriteMembership(cx, cell, region, m)
	}
}

/**
 * The region's other occurrences `rest` with the one fact of `m`'s relation fixed where they bind its key: each key
 * column's variable fixed to the fact's literal at each occurrence that binds it. A relation of one fact is its key's
 * one value, so its membership is that value, which the region states as constants: every key the closed occurrence
 * gave the region, its key columns fixed, stays one of the region's (a take over it ordered by no column stays totally
 * ordered), where a predicate of membership states none.
 */
const fixedAt = (
	ed: DagEditor,
	rest: ReadonlyArray<Occurrence>,
	m: Membership,
	fact: ReadonlyArray<TypedLiteral>
): ReadonlyArray<Occurrence> => {
	const fixed = new Map<string, TypedLiteral>()
	m.key.forEach((value, i) => {
		if (value.kind === "var") {
			fixed.set(value.var.id, closedCell(fact, i))
		}
	})
	return rest.map((x) => {
		const constants = x.bindings.flatMap((b) => {
			const literal = fixed.get(b.var.id)
			return literal === undefined
				? []
				: [
						{
							column: b.column,
							expr: ed.expr({
								kind: "literal",
								value: literal,
								args: [],
								type: b.var.type,
								nonNull: "literal"
							})
						}
					]
		})
		return constants.length === 0 ? x : { ...x, constants: [...x.constants, ...constants] }
	})
}

/**
 * The membership `m` of the region `cell` holds made a predicate over it, or nothing where it is a roster's; refused where
 * a correlated source of the region is read past it too, which the predicate's filter over the region would leave
 * reading the region's columns where nothing binds them (DagEditor above).
 */
const rewriteMembership = (cx: RewriteCx, cell: Cell, region: Region, m: Membership): boolean => {
	const ed: DagEditor = cx.editor
	const o = m.occurrence
	const rest = region.occurrences.filter((x) => x.id !== o.id)
	const outputs: Array<NodeId> = [cell.id]
	const [fact, ...more] = m.facts
	if (fact !== undefined && more.length === 0) {
		ed.set(cell, { ...region, occurrences: fixedAt(ed, rest, m, fact) })
	} else if (m.evidence.kind === "roster") {
		ed.set(cell, { ...region, occurrences: rest })
	} else {
		const remaining: Region = { ...region, occurrences: rest }
		const pred = predicateOf(ed, cell, m)
		const above = ed.above(cell)
		if (above === undefined) {
			return false
		}
		/**
		 * The predicate reads the bound variables as the region's columns: one the region does not deliver widens it,
		 * and a projection restores the heading it had.
		 */
		const read = new Set(columnReads([pred]).map((r) => r.name))
		const heading = widenedHeading(
			region.heading,
			region.vars.filter((v) => read.has(v.name))
		)
		const widened = heading.length > region.heading.length
		ed.set(cell, { ...remaining, heading, meta: derivedMeta(region.meta) })
		above.insert((input) => {
			const f = ed.add({
				kind: "Filter",
				input,
				pred,
				heading,
				meta: widened ? derivedMeta(region.meta) : region.meta,
				loc: undefined
			})
			outputs.push(f.id)
			if (!widened) {
				return f
			}
			const restored = ed.add({
				kind: "ProjectSet",
				input: f,
				out: region.heading.map((c) => ({ name: c.name, expr: ed.column(f, c) })),
				heading: region.heading,
				meta: region.meta,
				loc: undefined
			})
			outputs.push(restored.id)
			return restored
		})
	}
	cx.certify(
		certificate({
			rule: membershipRule,
			inputs: [o.source.id, cell.id],
			outputs,
			premises: nodePremises([o.source.id]),
			context: "immediate",
			preservedHeading: region.heading.map((c) => c.name),
			equality: equalityOf(m),
			coercion: [],
			params: []
		})
	)
	return true
}

const membershipPotential: Potential = (cx) => {
	const shaped = cx.cells.order.flatMap((cell) => {
		const node = cell.current
		return node.kind === "MatchRegion" ? shapedMemberships(cx, cell, node) : []
	})
	return shaped.filter((m) => !cx.cells.lateral(m.occurrence.source)).length
}

/**
 * The R07 pass, over the installation's closed constants.
 *
 * R07: keep finite schema facts visible to PostgreSQL. Pattern: an occurrence of a declared closed relation's every
 * fact that only tests membership (membershipOf): it reads every key column, each as a variable another occurrence of
 * the region binds or a constant, and no payload column. Joining a VALUES source for facts the schema already fixes
 * hides them from the planner and hashes them per statement; the occurrence becomes a predicate over the region
 * instead:
 *
 * - an occurrence of a relation of one fact is that fact's key: each other occurrence that binds a key variable fixes
 *   its column to the fact's literal, so every key the occurrence gave the region stays one of its keys (fixedAt);
 * - a roster's occurrence of more facts is a tautology, since the domain that types the variable's column holds only
 *   the roster's live codes, and it disappears;
 * - a closed relation's occurrence is the membership test of its key, closedHas, which lowers to one binary search of
 *   the relation's installed codes at the key's mixed-radix index (lower/conservative/expr closedRead): O(log n) per
 *   row in the relation's facts, with no join.
 *
 * The predicate reads the bound variables as columns of the remaining region; a variable the region does not deliver
 * (a join variable outside its heading) widens it under the filter, and a projection restores its heading.
 *
 * Only a membership is a search. An occurrence that reads a payload column, leaves a key column free, or reads a
 * relation the simplifier narrowed keeps its VALUES source of the facts it reads (lower/conservative/closed), which the
 * planner sees, never unnested from the installed constant.
 *
 * The facts are the schema's, compiled into the installation as the constants the lowering reads, and the same at
 * every statement: the rewrite's evidence is the Closed node's facts alone, in the immediate context.
 *
 * Potential: the number of membership-only closed occurrences, at most the DAG's occurrences. A rewrite removes one
 * and makes no other one: removing an occurrence only shrinks the variables the others' memberships find bound
 * elsewhere, and its constants read no column, so no source turns uncorrelated.
 */
export const closedPass = rewritePass({
	name: "closed",
	rules: [membershipRuleOf],
	potential: () => membershipPotential
})
