import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import type { FieldContainment } from "#compiler/analysis/theory/unit.ts"
import { type FieldName, statedFieldName } from "#compiler/core/field-name.ts"
import type { VarId } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import type { ContainedDependency } from "#compiler/ir/keys.ts"
import {
	type Occurrence,
	type RelNode,
	regionVarClasses,
	unionArms,
	type VarDecl
} from "#compiler/ir/rel.ts"
import type { Owned } from "#compiler/schema/own.ts"

/**
 * Containments of one relation's fields in another's, field for field, and the dependencies each gives: the declared
 * ones a schema states, and those a derived relation's definition proves of its columns, where every arm draws them
 * from one row of a relation (`viewDependencies`), each over every row of its source (analysis/theory/unit.ts
 * FieldContainment, of no `selection`). One rule gives a dependency of either (`containmentDependencies`).
 */

/**
 * A schema's declared containments (wholeContainments) beside the schema they are of: what every draw of its
 * definitions and every dependency its containments give read, collected once for the schema (schemaContainments,
 * held by its checked schema, analysis/schema.ts CheckedSchema `containments`), where each derived relation's and
 * each world relation's definition collected them again from every statement of the schema, O(definitions x
 * statements) (metis's suite schema at its basis: 2.5 s of CPU of its CheckedSchema's construction).
 */
export interface SchemaContainments {
	readonly owned: Owned
	/** Those onto an ordinary relation, whose stored rows a draw reads. */
	readonly declared: ReadonlyMap<string, ReadonlyArray<FieldContainment>>
	/** Onto any relation, ordinary, derived or closed (wholeContainments): every row of the contained relation's fields
	 * is one of the target's rows' (analysis/isolation/facts.ts RelationFacts `containments`). */
	readonly whole: ReadonlyMap<string, ReadonlyArray<FieldContainment>>
}

/** The declared containments of `owned`, collected once (SchemaContainments). */
export const schemaContainments = (owned: Owned): SchemaContainments => {
	const whole = wholeContainments(owned)
	return {
		owned,
		whole,
		declared: new Map(
			[...whole].flatMap(([relation, containments]) => {
				const onto = containments.filter((c) => owned.relations[c.to]?.kind === "relation")
				return onto.length > 0 ? [[relation, onto] as const] : []
			})
		)
	}
}

/**
 * Each relation's declared containments that read every fact of it, onto any relation, field for field, by its name: a
 * side that selects reads some facts alone, and so does one with a pred term, whose pred(x) is defined only where x is
 * above zero (scalar/natural.ts predTerm), so a fact at x = 0 is none of its; a pair that reads no field is no field's
 * containment, nor a statement whose every pair reads none. A target side that selects or reads a pred term holds its
 * rows among the target's still.
 */
const wholeContainments = (owned: Owned): ReadonlyMap<string, ReadonlyArray<FieldContainment>> => {
	const out = new Map<string, Array<FieldContainment>>()
	for (const { statement: s } of owned.statements) {
		if (
			s.kind !== "contained" ||
			s.left.selection.conjuncts.length > 0 ||
			s.pairs.some((p) => p.left.kind === "pred")
		) {
			continue
		}
		const pairs = s.pairs.flatMap((p) =>
			p.left.kind === "field" && p.right.kind === "field"
				? [{ from: statedFieldName(p.left.field), to: statedFieldName(p.right.field) }]
				: []
		)
		if (isNonEmpty(pairs)) {
			out
				.getOrInsertComputed(s.left.relation, () => [])
				.push({ from: s.left.relation, to: s.right.relation, pairs, selection: [] })
		}
	}
	return out
}

/**
 * The dependencies a containment's `pairs` onto a relation of declared keys `keys` give the side it contains: for each
 * key whose every field it maps onto, the fields mapped onto the key determine every field it maps, since two rows that
 * agree on them map to one row of the target, which its key's value names alone; none where it maps the key alone.
 */
export const containmentDependencies = (
	target: string,
	pairs: ReadonlyArray<FieldContainment["pairs"][number]>,
	keys: ReadonlyArray<ReadonlyArray<FieldName>>
): ReadonlyArray<ContainedDependency> =>
	keys.flatMap((key, i) => {
		const by = key.flatMap((f) => pairs.flatMap((p) => (p.to === f ? [p.from] : [])))
		return by.length === key.length && pairs.some((p) => !by.includes(p.from))
			? [{ by, fields: pairs.map((p) => p.from), target, pairs, key, primary: i === 0 }]
			: []
	})

/** The declared keys of the ordinary relation `name` of `owned`, each its fields, its primary key first; none for any
 * other relation. */
const keysOf = (owned: Owned, name: string): ReadonlyArray<ReadonlyArray<FieldName>> => {
	const relation = owned.relations[name]
	return relation?.kind === "relation" ? relation.keys.map((k) => k.fields) : []
}

/**
 * The dependencies each relation's declared containments give it, by its name (ir/law.ts RelationInfo `determined`):
 * each containment that reads every fact of its relation, onto an ordinary relation, gives what its pairs give
 * (`containmentDependencies`).
 */
export const declaredDependencies = (
	schema: SchemaContainments
): ReadonlyMap<string, ReadonlyArray<ContainedDependency>> =>
	new Map(
		[...schema.declared].map(
			([relation, containments]) =>
				[
					relation,
					containments.flatMap((c) =>
						containmentDependencies(c.to, c.pairs, keysOf(schema.owned, c.to))
					)
				] as const
		)
	)

/**
 * The columns of a node's rows that each row takes, jointly, from one row of `relation`, each at a field of that
 * relation (`pairs`, each the node's column `from` at the relation's field `to`, a set: a column at two fields where a
 * containment maps one field onto two, and two columns at one), and the declared containments it rides on to reach
 * that relation (`through`), each hop a relation's containment in its target: none where a row of the relation is read
 * itself.
 */
interface Draw {
	readonly relation: string
	readonly pairs: ReadonlyArray<FieldContainment["pairs"][number]>
	readonly through: ReadonlyArray<ContainmentHop>
}

/** A declared containment a draw rides on: `relation`'s, in `target`. */
export interface ContainmentHop {
	readonly relation: string
	readonly target: string
}

/** The hops of `a` and of `b`, each once, in the order first met. */
const hopsOf = (
	a: ReadonlyArray<ContainmentHop>,
	b: ReadonlyArray<ContainmentHop>
): ReadonlyArray<ContainmentHop> => [
	...a,
	...b.filter((h) => !a.some((x) => x.relation === h.relation && x.target === h.target))
]

/**
 * `draw` and every draw a declared containment of its relation carries it into, transitively: a row of the relation
 * holds its contained fields as one row of the target, so the columns drawn from those fields are drawn from that row,
 * each at every field the containment maps its field onto. Each draw is one fact, a relation and its pairs
 * (`drawKey`), so two containments into one target, or one relation's containment in itself, carry two draws when
 * they map other columns; the draws are finitely many sets of pairs, so the walk ends, each met once, by the path
 * that first reached it.
 */
const closedDraws = (
	draw: Draw,
	containments: ReadonlyMap<string, ReadonlyArray<FieldContainment>>
): ReadonlyArray<Draw> => {
	const out: Array<Draw> = [draw]
	const seen = new Set<string>([drawKey(draw)])
	for (const at of out) {
		for (const c of containments.get(at.relation) ?? []) {
			const next: Draw = {
				relation: c.to,
				pairs: pairSet(
					at.pairs.flatMap(({ from, to }) =>
						c.pairs.flatMap((p) => (p.from === to ? [{ from, to: p.to }] : []))
					)
				),
				through: [...at.through, { relation: at.relation, target: c.to }]
			}
			const key = drawKey(next)
			if (next.pairs.length > 0 && !seen.has(key)) {
				seen.add(key)
				out.push(next)
			}
		}
	}
	return out
}

/** A draw's pairs as a set: each column at each field once, in the order first met. */
const pairSet = (
	pairs: ReadonlyArray<FieldContainment["pairs"][number]>
): ReadonlyArray<FieldContainment["pairs"][number]> => {
	const out = new Map<string, FieldContainment["pairs"][number]>()
	for (const p of pairs) {
		out.getOrInsert(JSON.stringify([p.from, p.to]), p)
	}
	return [...out.values()]
}

/** The draws of `node`'s rows at `rename`'s columns, each renamed to the column it names, those it names alone kept. */
const renamedDraws = (
	draws: ReadonlyArray<Draw>,
	rename: (column: FieldName) => ReadonlyArray<FieldName>
): ReadonlyArray<Draw> =>
	draws.flatMap((d) => {
		const pairs = pairSet(
			d.pairs.flatMap(({ from, to }) => rename(from).map((named) => ({ from: named, to })))
		)
		return pairs.length > 0 ? [{ relation: d.relation, pairs, through: d.through }] : []
	})

/** The columns two draws of one relation both take from it at the same field: what a row of either arm draws there. */
const commonDraw = (a: Draw, b: Draw): Draw | undefined => {
	if (a.relation !== b.relation) {
		return undefined
	}
	const pairs = a.pairs.filter((p) => b.pairs.some((q) => q.from === p.from && q.to === p.to))
	return pairs.length > 0
		? { relation: a.relation, pairs, through: hopsOf(a.through, b.through) }
		: undefined
}

/**
 * One definition's walk of its draws: the schema's declared containments, and each node's draws once computed, so a node
 * the definition reads along several paths (an arm and an occurrence over one sub-query) is walked once.
 */
interface Drawing {
	readonly containments: ReadonlyMap<string, ReadonlyArray<FieldContainment>>
	readonly known: Map<RelNode, ReadonlyArray<Draw>>
}

/** The text that names a draw's relation and its columns at their fields, whatever containments it rides on. */
const drawKey = (d: Draw): string =>
	JSON.stringify([
		d.relation,
		d.pairs
			.toSorted((a, b) => compareStrings(a.from, b.from) || compareStrings(a.to, b.to))
			.map((p) => [p.from, p.to])
	])

/**
 * `draws` as a set: one draw for each relation and each set of its columns at its fields, riding on every containment any
 * draw it stands for rides on (`hopsOf`). Draws of one relation that one occurrence after another, or one containment
 * path after another, reaches differ in nothing but their hops, and a union meets each arm's draws with what its arms
 * before kept: without the set, its draws were the product of its arms' (a 4-arm union of metis's ops role held 6,098
 * draws, 34 distinct, and its compile ran out of memory); with it, at most the distinct draws its arms meet in.
 */
const drawSet = (draws: ReadonlyArray<Draw>): ReadonlyArray<Draw> => {
	const out = new Map<string, Draw>()
	for (const d of draws) {
		const key = drawKey(d)
		const had = out.get(key)
		out.set(key, had === undefined ? d : { ...had, through: hopsOf(had.through, d.through) })
	}
	return [...out.values()]
}

/** The draws of `node` in `drawing` (drawsOf) as a set (`drawSet`), each node's computed once. */
const drawn = (node: RelNode, drawing: Drawing): ReadonlyArray<Draw> => {
	const known = drawing.known.get(node)
	if (known !== undefined) {
		return known
	}
	const draws = drawSet(drawsOf(node, drawing))
	drawing.known.set(node, draws)
	return draws
}

/**
 * Each column an occurrence of the region `node` binds, by its name, to the region's heading columns, in its heading's
 * order, whose variable (the first the region declares of the column's name) is of a class one of the column's
 * bindings binds: the region's columns a row draws from the occurrence's column, since a variable equals every column
 * its class binds.
 */
const boundColumns = (
	node: Extract<RelNode, { readonly kind: "MatchRegion" }>
): ((o: Occurrence) => ReadonlyMap<FieldName, ReadonlyArray<FieldName>>) => {
	const classOf = regionVarClasses(node)
	const vars = new Map<FieldName, VarDecl>()
	for (const v of node.vars) {
		vars.getOrInsert(v.name, v)
	}
	const headed = node.heading.flatMap((h) => {
		const v = vars.get(h.name)
		return v === undefined ? [] : [{ name: h.name, class: classOf(v) }]
	})
	return (o) => {
		const classes = new Map<FieldName, Set<VarId>>()
		for (const b of o.bindings) {
			classes.getOrInsertComputed(b.column, () => new Set()).add(classOf(b.var))
		}
		return new Map(
			[...classes].map(
				([column, bound]) =>
					[column, headed.flatMap((h) => (bound.has(h.class) ? [h.name] : []))] as const
			)
		)
	}
}

/**
 * The draws of a node's rows (`Draw`), each a relation every row of the node takes the drawn columns from, jointly, from
 * one row: a stored relation's own rows, closed under its declared containments; a region's columns that one
 * occurrence's source binds, its row's (every binding of a region is a row of each occurrence, and a variable equals
 * every column its class binds); a projection's columns that read an input column as it stands (a column it computes
 * or casts draws nothing); the rows a node keeps of its input or its left side as they stand (a filter, a step, a take,
 * an ordered result, an existence test or mark, a set difference) or of either side (an intersection); a fold's grouping
 * columns, its input's; and a union's columns that every arm draws from one relation at one field, since each row of the
 * union is a row of some arm. Every other node draws nothing: a view read by its table, a closed relation's values, the
 * statement's sets.
 */
const drawsOf = (node: RelNode, drawing: Drawing): ReadonlyArray<Draw> => {
	switch (node.kind) {
		case "Base":
			return node.relationKind === "relation"
				? closedDraws(
						{
							relation: node.relation,
							pairs: pairSet(node.heading.map((c) => ({ from: c.name, to: c.name }))),
							through: []
						},
						drawing.containments
					)
				: []
		case "MatchRegion": {
			const bound = boundColumns(node)
			return node.occurrences.flatMap((o) => {
				const named = bound(o)
				return renamedDraws(drawn(o.source, drawing), (column) => named.get(column) ?? [])
			})
		}
		case "ProjectSet": {
			const named = new Map<FieldName, Array<FieldName>>()
			for (const o of node.out) {
				if (o.expr.kind === "column" && o.expr.column.node === node.input.id) {
					named.getOrInsertComputed(o.expr.column.name, () => []).push(o.name)
				}
			}
			return renamedDraws(drawn(node.input, drawing), (column) => named.get(column) ?? [])
		}
		case "Filter":
		case "Step":
		case "Take":
		case "OrderedResult":
			return drawn(node.input, drawing)
		case "SemiJoin":
		case "AntiJoin":
		case "MarkJoin":
		case "Difference":
			return drawn(node.left, drawing)
		case "Intersect":
			return [...drawn(node.left, drawing), ...drawn(node.right, drawing)]
		case "Group":
			return renamedDraws(drawn(node.input, drawing), (column) =>
				node.keys.includes(column) ? [column] : []
			)
		case "Union": {
			const [first, ...rest] = unionArms(node.groups)
			return rest.reduce<ReadonlyArray<Draw>>(
				(kept, arm) => {
					const armDraws = drawn(arm, drawing)
					return drawSet(
						kept.flatMap((a) =>
							armDraws.flatMap((b) => {
								const common = commonDraw(a, b)
								return common === undefined ? [] : [common]
							})
						)
					)
				},
				drawn(first, drawing)
			)
		}
		case "Closed":
		case "Context":
		case "InputSet":
		case "Delta":
		case "Produce":
		case "Recursive":
		case "SelfRef":
		case "ApproximateNearest":
		case "Attach":
		case "Forbid":
		case "Window":
		case "OrderedSetAggregate":
		case "Call":
			return []
	}
}

/** The draws of a definition rooted at `root` over the schema's declared containments (drawsOf), as a set. */
const viewDraws = (schema: SchemaContainments, root: RelNode): ReadonlyArray<Draw> =>
	drawn(root, { containments: schema.declared, known: new Map() })

/**
 * The dependencies a derived relation's columns hold, its definition rooted at `root` over `owned`: for each relation
 * every row of the definition draws columns from, jointly, at fields of one of its rows (`drawsOf`), those columns are
 * contained in that relation, field for field, and the containment gives what a declared one would
 * (`containmentDependencies`). A dependency that holds in each arm of a union alone does not hold of the union, whose two
 * arms' rows may agree where the arms' relations differ; a containment every arm holds into one relation holds of every
 * row of the union, each some arm's row, so the dependency its target's key gives holds of the union: each sitting's
 * status drawn, in every rule, from its assignment's (child, number) or from its events', which its assignment's
 * contain, so its number, which keys an assignment, determines its child. The dependencies rank and prove the reads of
 * the view (a chain's order, a per-key read: lower/optimize/cte-policy boundPrefix), never a row a read returns, so a
 * containment the schema checks at COMMIT, deferred, gives its dependency while a transaction holds a row it has yet to
 * meet: the proof reads the facts every committed state holds.
 */
export const viewDependencies = (
	schema: SchemaContainments,
	root: RelNode
): ReadonlyArray<ContainedDependency> =>
	viewDraws(schema, root).flatMap((d) =>
		containmentDependencies(d.relation, d.pairs, keysOf(schema.owned, d.relation))
	)

/**
 * The containments of derived relation `name`'s columns, its definition rooted at `root` over `owned`: for each relation
 * every row of the definition draws columns from, jointly, at fields of one of its rows (`drawsOf`), those columns in
 * that relation, field for field, and the declared containments the draw rides on to reach it (`through`), which every
 * arm's draw rides on together: each row of the view is some arm's row, whose fields a row of the target holds by them.
 */
export const viewContainments = (
	schema: SchemaContainments,
	name: string,
	root: RelNode
): ReadonlyArray<FieldContainment & { readonly through: ReadonlyArray<ContainmentHop> }> =>
	viewDraws(schema, root).flatMap((d) => {
		const { pairs } = d
		return isNonEmpty(pairs)
			? [{ from: name, to: d.relation, pairs, selection: [], through: d.through }]
			: []
	})
