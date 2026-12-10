import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { NodeId, ParamId } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { groupedSets, type NonEmptyReadonlySet } from "#compiler/core/set.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import type { ParamDecl } from "#compiler/ir/products.ts"
import {
	callArgs,
	type Heading,
	type NodeOf,
	type RelDag,
	type RelNode,
	unionArms
} from "#compiler/ir/rel.ts"
import { routable } from "#compiler/ir/scalar.ts"
import { pairsOf } from "#compiler/logical/join-condition.ts"
import type { Props } from "#compiler/logical/props.ts"

/**
 * What a read program's answer depends on, by the installed tables it reads: each stored relation's, an authored one's
 * or a stored derived relation's, which the judge's upkeep writes in the writing transaction itself, with its routes. A
 * change of any other relation changes no answer of it, and a change of a table's row whose routed fields all differ
 * from the parameters they route by changes no answer under that binding.
 */
export interface Footprint {
	readonly tables: ReadonlyMap<string, Routes>
}

/**
 * The routes of a table a read program reads: each field every read of its relation fixes to a declared scalar parameter
 * of a routable carrier (ir/scalar.ts routable), to that parameter's declared name, in code point order of the fields. A
 * field every read fixes to two parameters routes by the one whose name is least in code point order, as a row the
 * answer depends on equals both. None routes every change of the table to every binding.
 */
export type Routes = ReadonlyMap<FieldName, string>

/**
 * What a consumer reads of a node's rows: each column, to the parameters it is fixed to in every row the consumer's
 * answer depends on, at least one. A column fixed to two parameters holds both, as a row the answer depends on equals
 * each, so a row whose column differs from any one of them is one the answer does not depend on. Every restriction is
 * built from its pairs of a column and a parameter (groupedSets), so no column's second parameter stands in for its
 * first, and no column is held to no parameter.
 */
type Restriction = ReadonlyMap<FieldName, NonEmptyReadonlySet<ParamId>>

const unrestricted: Restriction = new Map()

/** The pairs a restriction is built from: each column with each parameter it is fixed to. */
const fixings = (r: Restriction): ReadonlyArray<readonly [FieldName, ParamId]> =>
	[...r].flatMap(([column, params]) => [...params].map((p) => [column, p] as const))

/**
 * What a footprint reads of a node's logical properties (footprintOf): the parameters each of its columns is fixed to
 * per evaluation, and its classes of equal columns, kept as the analysis drops the rest (logical/annotate.ts KeptProps
 * read).
 */
export interface RouteFacts {
	readonly fixed: Restriction
	readonly classes: Props["classes"]
}

/** What a footprint reads of a node's properties (RouteFacts). */
export const routeFacts = (props: Props): RouteFacts => ({
	fixed: paramFixed(props),
	classes: props.classes
})

/** The parameters each column of a node is fixed to per evaluation (logical/props.ts Props fixed). */
const paramFixed = (props: Props): Restriction =>
	groupedSets(
		[...props.fixed].flatMap(([column, names]) =>
			names.flatMap((n) => (n.name.kind === "param" ? [[column, n.name.param] as const] : []))
		)
	)

/** Both restrictions at once: each column to every parameter either fixes it to. */
const joined = (a: Restriction, b: Restriction): Restriction =>
	groupedSets([...fixings(a), ...fixings(b)])

/**
 * What every consumer's restriction holds: each column all of them fix, to the parameters all of them fix it to. A row
 * any one consumer depends on is one the program's answer depends on.
 */
const common = (received: ReadonlyArray<Restriction>): Restriction => {
	const [first, ...rest] = received
	if (first === undefined) {
		return unrestricted
	}
	return groupedSets(
		fixings(first).filter(([column, p]) => rest.every((r) => r.get(column)?.has(p) === true))
	)
}

/** A restriction closed under a node's classes of equal columns: a column equal to a fixed one is fixed alike. */
const closedUnder = (props: Pick<RouteFacts, "classes">, r: Restriction): Restriction =>
	groupedSets(
		fixings(r).flatMap(([column, p]) =>
			(props.classes.get(column) ?? [column]).map((member) => [member, p] as const)
		)
	)

/** The restriction on the columns `columns` names, each kept under its own name. */
const within = (r: Restriction, columns: Iterable<FieldName>): Restriction => {
	const out = new Map<FieldName, NonEmptyReadonlySet<ParamId>>()
	for (const column of columns) {
		const params = r.get(column)
		if (params !== undefined) {
			out.set(column, params)
		}
	}
	return out
}

/** The restriction on a heading's columns. */
const onHeading = (r: Restriction, heading: Heading): Restriction =>
	within(
		r,
		heading.map((c) => c.name)
	)

/** The restriction carried along `pairs`, each consumer column's parameters given to the input column it pairs with. */
const carried = (
	r: Restriction,
	pairs: ReadonlyArray<{ readonly from: FieldName; readonly to: FieldName }>
): Restriction =>
	groupedSets(
		pairs.flatMap(({ from, to }) => [...(r.get(from) ?? [])].map((p) => [to, p] as const))
	)

/**
 * What a match region's occurrence reads of its source's rows: each source column bound to a variable the region's
 * restriction fixes, and each one the occurrence fixes to a parameter itself. A region's rows are the joins of its
 * occurrences' rows, each bound column equal to its variable, so a source row whose bound column differs from its
 * variable's parameter joins into no row the answer depends on.
 */
const occurrenceReads = (
	occurrence: NodeOf<"MatchRegion">["occurrences"][number],
	r: Restriction
): Restriction =>
	joined(
		carried(
			r,
			occurrence.bindings.map((b) => ({ from: b.var.name, to: b.column }))
		),
		groupedSets(
			occurrence.constants.flatMap((c) =>
				c.expr.kind === "param" ? [[c.column, c.expr.param] as const] : []
			)
		)
	)

/**
 * What a node gives each of its inputs, from what its own consumers read of it (`r`, closed under its classes): an input
 * whose row the node keeps as it is, under its own columns, is read as the node is; a join's other side through the
 * columns it pairs; a fold, a window or an ordered set through the columns it groups by, whose groups' rows are each
 * group's own; a projection through the columns it outputs as they are; an attachment's child through its
 * correlation. A node whose rows each depend on every row of its input (a take, a nearest search, a recursion, a
 * producer) restricts nothing it reads. A source reads no node.
 */
const reads = (node: RelNode, r: Restriction): ReadonlyArray<readonly [RelNode, Restriction]> => {
	switch (node.kind) {
		case "Base":
		case "Closed":
		case "Context":
		case "InputSet":
		case "Delta":
		case "SelfRef":
			return []
		case "MatchRegion":
			return node.occurrences.map((o) => [o.source, occurrenceReads(o, r)] as const)
		case "Filter":
		case "OrderedResult":
		case "Step":
			return [[node.input, onHeading(r, node.input.heading)]]
		case "Forbid":
			return [[node.violation, onHeading(r, node.violation.heading)]]
		case "ProjectSet":
			return [
				[
					node.input,
					carried(
						r,
						node.out.flatMap((o) =>
							o.expr.kind === "column" && o.expr.column.node === node.input.id
								? [{ from: o.name, to: o.expr.column.name }]
								: []
						)
					)
				]
			]
		case "SemiJoin":
		case "AntiJoin":
		case "MarkJoin":
			return [
				[node.left, onHeading(r, node.left.heading)],
				[
					node.right,
					carried(
						r,
						pairsOf(node.on, node.left.id, node.right.id).map((p) => ({
							from: p.left,
							to: p.right
						}))
					)
				]
			]
		case "Intersect":
		case "Difference":
			return [
				[node.left, onHeading(r, node.left.heading)],
				[node.right, onHeading(r, node.right.heading)]
			]
		case "Union":
			return unionArms(node.groups).map((arm) => [arm, onHeading(r, arm.heading)] as const)
		case "Group":
		case "OrderedSetAggregate":
			return [[node.input, within(r, node.keys)]]
		case "Window":
			return [[node.input, within(r, node.partition)]]
		case "Attach":
			return [
				[node.parent, onHeading(r, node.parent.heading)],
				[
					node.child,
					carried(
						r,
						node.correlation.map((c) => ({ from: c.parent, to: c.child }))
					)
				]
			]
		case "Take":
		case "Produce":
			return [[node.input, unrestricted]]
		case "ApproximateNearest":
			return [[node.source, unrestricted]]
		case "Call":
			return callArgs(node.function).flatMap((a) =>
				a.kind === "rows" ? [[a.rows, unrestricted] as const] : []
			)
		case "Recursive":
			return [
				[node.base, unrestricted],
				[node.step, unrestricted],
				[node.self, unrestricted]
			]
	}
}

/**
 * The footprint of a read program (Footprint), over its DAG at the base level, every world relation it reads its
 * definition (program/workload/world.ts inlineWorlds), and the logical analysis of that DAG, `analysis`, whose fixed
 * facts it reads; `params` are the program's declared parameters.
 *
 * What the answer depends on is read from the roots down: a root's every row; then each node's, what every consumer of
 * it reads of its rows (`common`), joined with the parameters its own fixed facts fix each column to and closed under
 * its classes; then what it reads of each input (`reads`). A Base reads its relation through its occurrence, so a field
 * of a stored relation, authored or derived, routes by a parameter when every Base over the relation fixes it to that
 * parameter; a field of a
 * carrier whose PostgreSQL text is not its codec's text routes nothing. A Base over a world relation is no node of a
 * base-level DAG.
 */
export const footprintOf = (
	dag: RelDag,
	facts: ReadonlyMap<RelNode, RouteFacts>,
	params: ReadonlyArray<ParamDecl>
): Footprint => {
	const received = new Map<NodeId, Array<Restriction>>()
	const receive = (node: RelNode, r: Restriction): void => {
		received.getOrInsertComputed(node.id, () => []).push(r)
	}
	for (const root of dag.roots) {
		receive(root, unrestricted)
	}
	const scans = new Map<string, Array<{ readonly heading: Heading; readonly r: Restriction }>>()
	for (const node of topoOrder(dag).toReversed()) {
		const held = defined(facts.get(node), "every node's route facts, read")
		const r = closedUnder(held, joined(common(received.get(node.id) ?? []), held.fixed))
		if (node.kind === "Base") {
			switch (node.relationKind) {
				case "relation":
				case "derived":
					scans.set(node.relation, [
						...(scans.get(node.relation) ?? []),
						{ heading: node.heading, r }
					])
					break
				case "world":
					defect(`a base-level program reads no world relation; it reads ${node.relation}`)
			}
		}
		for (const [input, read] of reads(node, r)) {
			receive(input, read)
		}
	}
	const named = new Map(
		params.flatMap((p) => (p.kind === "scalar" ? [[p.id, p.name] as const] : []))
	)
	const tables = new Map<string, Routes>()
	for (const relation of [...scans.keys()].toSorted(compareStrings)) {
		const occurrences = scans.get(relation) ?? []
		const fixed = common(occurrences.map((o) => o.r))
		const routes: Array<readonly [FieldName, string]> = []
		for (const column of occurrences[0]?.heading ?? []) {
			const [param] = [...(fixed.get(column.name) ?? [])]
				.flatMap((p) => {
					const name = named.get(p)
					return name === undefined ? [] : [name]
				})
				.toSorted(compareStrings)
			if (param !== undefined && routable[column.type.carrier]) {
				routes.push([column.name, param])
			}
		}
		tables.set(relation, new Map(routes.toSorted(([a], [b]) => compareStrings(a, b))))
	}
	return { tables }
}
