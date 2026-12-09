import type { FieldName } from "#compiler/core/field-name.ts"
import type { VarId } from "#compiler/core/ids.ts"
import { exprClosure } from "#compiler/ir/expr.ts"
import { comparedValue } from "#compiler/ir/injective.ts"
import { heldKey } from "#compiler/ir/keys.ts"
import {
	deliveredInput,
	type NodeOf,
	type Occurrence,
	regionLocals,
	regionVarClasses,
	type RelNode,
	scopeExprs,
	type VarDecl
} from "#compiler/ir/rel.ts"

/**
 * Whether one evaluation of `n` delivers every row it reads, so a reader that evaluates it again for each of its own
 * rows reads again only rows it delivers and the descents to them, never a row it tests away, folds or takes past
 * (lower/conservative/context.ts #lateralOf). A stored table delivers what its seek at a reader's values reaches (a
 * Base of an ordinary or a stored derived relation); a node that passes its input's rows on (deliveredInput, a step, a
 * window) delivers as its input does; a projection where it copies a key of its input (holdsKey), so no two rows it
 * reads are one it delivers; a region at one occurrence (regionDelivers). Every other node may read a row it does not
 * deliver: a world relation's view reads its definition, any query over the role's base; a filter, a semi-join's or an
 * anti-join's left, an intersection and a difference test their rows, a mark join its right's; a take, a fold and a
 * search deliver a bounded part; a union may read one row in two arms, a producer produce none of a row, a recursion
 * read a row again a round; and a closed relation, an input set, a delta, the context and a call read their rows at a
 * reader's values by no index.
 */
export const deliversEveryRowRead = (n: RelNode): boolean => {
	switch (n.kind) {
		case "Base":
			return n.relationKind !== "world"
		case "Step":
		case "Window":
			return deliversEveryRowRead(n.input)
		case "OrderedResult":
		case "Attach":
		case "Forbid":
		case "Filter":
		case "Take":
		case "SemiJoin":
		case "AntiJoin":
		case "Intersect":
		case "Difference": {
			const input = deliveredInput(n)
			return input !== undefined && deliversEveryRowRead(input)
		}
		case "ProjectSet":
			return (
				holdsKey(
					n.input,
					new Set(
						n.out.flatMap((o) => {
							const v = comparedValue(o.expr)
							return v.kind === "column" ? [v.column.name] : []
						})
					)
				) && deliversEveryRowRead(n.input)
			)
		case "MatchRegion":
			return regionDelivers(n)
		case "Closed":
		case "Context":
		case "InputSet":
		case "Delta":
		case "MarkJoin":
		case "Union":
		case "Group":
		case "Produce":
		case "Recursive":
		case "SelfRef":
		case "ApproximateNearest":
		case "OrderedSetAggregate":
		case "Call":
			return false
	}
}

/** Whether `held`, columns of `n`, hold a key `n` claims (MetaSpec logicalKeys): no two of its rows agree on them. */
const holdsKey = (n: RelNode, held: ReadonlySet<FieldName>): boolean =>
	n.meta.logicalKeys.some((k) => heldKey(k.choices, (c) => held.has(c)) !== undefined)

/**
 * Whether fixing the variable classes `fixed` (`classOf`'s) holds each of `rows`, occurrences of one region, to one row,
 * so no two of the rows their join makes agree on those classes: an occurrence is held where the columns `columns`
 * gives of it (its constants of a fixed value, the columns a reader reads of its rows) and its bindings of a fixed
 * class hold a key of its source (holdsKey), every class it binds then fixed for the rest, until none is left or no
 * other is held. The rows before a read LATERAL to them hold each value it reads once where this holds at the classes
 * it reads (lower/conservative/match-region regionParts rowsBefore, lower/shapes/region heldChain).
 */
export const eachHeldOnce = (
	rows: ReadonlyArray<Occurrence>,
	classOf: (v: VarDecl) => VarId,
	fixed: Iterable<VarId>,
	columns: (o: Occurrence) => Iterable<FieldName>
): boolean => {
	const at = new Set(fixed)
	const held = new Set<Occurrence>()
	for (let grew = true; grew;) {
		grew = false
		for (const p of rows) {
			if (
				held.has(p) ||
				!holdsKey(
					p.source,
					new Set([
						...columns(p),
						...p.bindings.filter((b) => at.has(classOf(b.var))).map((b) => b.column)
					])
				)
			) {
				continue
			}
			held.add(p)
			for (const b of p.bindings) {
				at.add(classOf(b.var))
			}
			grew = true
		}
	}
	return held.size === rows.length
}

/**
 * Whether a region delivers every row it reads (deliversEveryRowRead): it reads one occurrence, whose source delivers
 * every row it reads, at its seek values alone, each binding a class of the region's variables of its own and each
 * constant and correlation reading no local value (scopeExprs, regionLocals), so nothing tests one of its columns
 * against another; and it holds a key of the source at the columns its heading delivers or a constant or a correlation
 * fixes (holdsKey), so no two rows it reads are one binding.
 */
const regionDelivers = (n: NodeOf<"MatchRegion">): boolean => {
	const [o, ...others] = n.occurrences
	if (o === undefined || others.length > 0) {
		return false
	}
	const classOf = regionVarClasses(n)
	const local = regionLocals(n)
	const delivered = new Set(n.heading.map((c) => c.name))
	const fixed = new Set([
		...n.vars.filter((v) => delivered.has(v.name)).map(classOf),
		...n.correlated.map((c) => classOf(c.var))
	])
	const classes = o.bindings.map((b) => classOf(b.var))
	return (
		new Set(classes).size === classes.length &&
		scopeExprs(n).every((x) =>
			exprClosure([x]).every((e) => e.kind !== "column" || !local.has(e.column.node))
		) &&
		holdsKey(
			o.source,
			new Set([
				...o.constants.map((c) => c.column),
				...o.bindings.filter((b) => fixed.has(classOf(b.var))).map((b) => b.column)
			])
		) &&
		deliversEveryRowRead(o.source)
	)
}
