/**
 * The unit a relation's rows are read at, one inference for every reader: whether fixing some columns holds a node's
 * rows at one unit's (`unitBound`), through every derivation, over the unit keys its relations state (rel.ts Base
 * unit), and the unit key a view's definition proves of its heading (`unitColumns`), which its Base states where it is
 * read from its table, so a stored derivation and a live one are read at one unit alike.
 */
import type { NodeOf, RelNode } from "#compiler/ir/rel.ts"
import { regionVarClasses, unionArms } from "#compiler/ir/rel.ts"

/**
 * The fields of a stored relation `bound` and `constant` hold, each closed under the dependencies its fields hold
 * (ir/keys.ts ContainedDependency, rel.ts Base determined): an ordinary relation's, its declared containments give it,
 * and a view's, its definition draws its columns from a relation whose key determines them. A dependency whose `by` they
 * hold holds every field it determines, bound where `by` holds a bound field, a constant where it holds constants alone.
 */
export const closedUnder = (
	base: NodeOf<"Base">,
	bound: ReadonlySet<string>,
	constant: ReadonlySet<string>
): { readonly bound: ReadonlySet<string>; readonly constant: ReadonlySet<string> } => {
	const determined = base.determined
	const b = new Set(bound)
	const c = new Set(constant)
	for (let grew = true; grew;) {
		grew = false
		for (const d of determined) {
			if (!d.by.every((f) => b.has(f) || c.has(f))) {
				continue
			}
			const into = d.by.some((f) => b.has(f)) ? b : c
			for (const f of d.fields) {
				if (!b.has(f) && !c.has(f)) {
					into.add(f)
					grew = true
				}
			}
		}
	}
	return { bound: b, constant: c }
}

/**
 * Whether a relation's unit key (rel.ts Base unit) is among `bound`: its rows there are one unit's, a stored relation's
 * by its declaration, a view's by what its definition proves of it (ir/keys.ts ViewRead unit).
 */
export const coversUnit = (base: NodeOf<"Base">, bound: ReadonlySet<string>): boolean =>
	base.unit.length > 0 && base.unit.every((f) => bound.has(f))

/**
 * Whether fixing each of `columns` of `node` holds every stored relation its rows read at one unit's rows, as
 * cte-policy keyPrefixBound holds them at a key's: a stored relation whose unit key the columns determine, through the dependencies
 * its containments give it (closedUnder); a union's every arm; a projection's, a filter's, a step's input at the columns
 * it keeps; a fold's input at its grouping keys among them; an existence test's left side; an attachment's parent; a
 * region with an occurrence of a stored relation so held at the classes the columns bind. A fold of a learner's
 * attempts narrowed to their stage is one learner's rows, as the learner's attempts are.
 */
export const unitBound = (node: RelNode, columns: ReadonlyArray<string>): boolean => {
	if (columns.length === 0) {
		return false
	}
	switch (node.kind) {
		case "Base":
			return coversUnit(node, closedUnder(node, new Set(columns), new Set()).bound)
		case "Union":
			return unionArms(node.groups).every((arm) => unitBound(arm, columns))
		case "ProjectSet": {
			const read = columns.flatMap((c) => {
				const e = node.out.find((o) => o.name === c)?.expr
				return e?.kind === "column" && e.column.node === node.input.id ? [e.column.name] : []
			})
			return unitBound(node.input, read)
		}
		case "Group":
			return unitBound(
				node.input,
				columns.filter((c) => node.keys.includes(c))
			)
		case "Step":
		case "Filter":
			return unitBound(node.input, columns)
		case "SemiJoin":
		case "AntiJoin":
			return unitBound(node.left, columns)
		case "Attach":
			return unitBound(node.parent, columns)
		case "MatchRegion": {
			const classOf = regionVarClasses(node)
			const held = new Set(
				columns.flatMap((c) => node.vars.filter((v) => v.name === c).map((v) => classOf(v)))
			)
			return node.occurrences.some(
				(o) =>
					o.source.kind === "Base" &&
					coversUnit(
						o.source,
						closedUnder(
							o.source,
							new Set(o.bindings.flatMap((b) => (held.has(classOf(b.var)) ? [b.column] : []))),
							new Set()
						).bound
					)
			)
		}
		case "ApproximateNearest":
		case "Call":
		case "Closed":
		case "Context":
		case "Delta":
		case "Difference":
		case "Forbid":
		case "InputSet":
		case "Intersect":
		case "OrderedResult":
		case "OrderedSetAggregate":
		case "Produce":
		case "Recursive":
		case "SelfRef":
		case "Take":
		case "Window":
			return false
	}
}

/**
 * The unit key a view's definition, rooted at `root`, proves of its heading `columns`: the fewest of them that hold its
 * rows at one unit's (`unitBound`), each dropped in heading order where the rest still hold them; none where its whole
 * heading holds none, its rows no one unit's. A derived relation whose every rule delivers a learner's child where its
 * relations hold the learner's unit is the learner's rows at its child: edullm's AttemptValueAt, an answer's or a
 * submitted save's instant, read by an attempt is one learner's rows, as the learner's values are.
 */
export const unitColumns = (
	root: RelNode,
	columns: ReadonlyArray<string>
): ReadonlyArray<string> => {
	if (!unitBound(root, columns)) {
		return []
	}
	let kept = [...columns]
	for (const column of columns) {
		const rest = kept.filter((c) => c !== column)
		if (unitBound(root, rest)) {
			kept = rest
		}
	}
	return kept
}
