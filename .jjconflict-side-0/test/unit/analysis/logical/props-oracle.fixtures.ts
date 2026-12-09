/** What the property of props-oracle.test.ts reads: what a node's properties decide, read off either implementation, and where two decisions first differ. */

import { constant, followed, type Gen, map, steeredAtList } from "@bjornpagen/testing/gen"
import {
	type Case,
	type Kept,
	type Kill,
	type Property,
	property
} from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Predicate as Pred, String as Str } from "effect"
import { type FieldName, statedFieldName } from "#compiler/core/field-name.ts"
import { edgeValues, nodeScopes, topoOrder } from "#compiler/ir/dag.ts"
import { Fold } from "#compiler/ir/fold.ts"
import { conservativeMeta, type RelDag, type RelNode } from "#compiler/ir/rel.ts"
import { logicalPropsOf, type Props, type PropsEnv, propsScratch } from "#compiler/logical/props.ts"
import { Ir } from "#test/support/fixtures/ir/build.ts"
import { workModel } from "#test/support/fixtures/ir/work.ts"
import {
	type GenConfig,
	type QueryCaseSketch,
	queryCaseSketchGen,
	resolveQueryCase
} from "#test/support/oracle/gen/case.ts"
import { referencePropsOf } from "#test/support/reference-props/props.ts"
import { doublyModel, int4 } from "#test/unit/analysis/logical/keys.fixtures.ts"
import { payloads } from "#test/unit/analysis/logical/order.fixtures.ts"

/** What a case of the property reaches: the decisions of the kinds the factor search, the classes and the fixed columns make. */
type OracleFeature =
	| "a key of several factors"
	| "a factor with another minimal key"
	| "a class of several columns"
	| "a fixed column named"
	| "a node of several heading groups"
	| "a node reading columns from outside it"

/** What the property states beside its draw: the situations its cases must reach, its kept cases and its kills. */
interface OracleStated {
	readonly situations: ReadonlyArray<OracleFeature>
	readonly kept: ReadonlyArray<Kept>
	readonly kills: ReadonlyArray<Kill>
}

/**
 * What a node's properties decide, as their readers read them: all but their representation (their dependencies'
 * table, its naming, the closure of nothing, the view a parent reads), which the readers outside the analysis read only
 * through these. Either implementation's properties are one.
 */
type Decided = Pick<
	Props,
	| "columns"
	| "outer"
	| "keys"
	| "classes"
	| "forest"
	| "distinct"
	| "factFields"
	| "card"
	| "provenance"
	| "context"
	| "discriminant"
	| "groups"
	| "fixed"
	| "prove"
	| "whole"
>

/**
 * The column sets a node's proof of a key is asked of: each column alone, the heading, each key and each key without
 * one of its columns, the sets a key's reader asks of (logical/props.ts identifiesFacts, analysis/derived keyIn).
 */
const asked = (props: Decided): ReadonlyArray<ReadonlyArray<FieldName>> => [
	props.columns,
	...Arr.map(props.columns, (c) => [c]),
	...Arr.flatMap(props.keys, (k) => [
		k.key,
		...Arr.map(k.key, (c) => Arr.filter(k.key, (other) => other !== c))
	])
]

/** A node's decisions, the proofs it gives of the asked sets among them. */
const decisionsOf = (props: Decided): unknown => ({
	columns: props.columns,
	outer: props.outer,
	keys: props.keys,
	classes: props.classes,
	forest: props.forest,
	distinct: props.distinct,
	factFields: props.factFields,
	card: props.card,
	provenance: props.provenance,
	context: props.context,
	discriminant: props.discriminant,
	groups: props.groups,
	fixed: props.fixed,
	whole: props.whole(),
	proofs: Arr.map(asked(props), (columns) => props.prove(columns))
})

/** The first difference `f` finds among `items`, by their order, or undefined where it finds none. */
const firstAmong = <A>(
	items: ReadonlyArray<A>,
	f: (item: A, i: number) => string | undefined
): string | undefined => {
	for (const [i, item] of items.entries()) {
		const found = f(item, i)
		if (found !== undefined) {
			return found
		}
	}
	return undefined
}

/** An object's own fields by name, in code unit order. */
const fieldsOf = (o: object): ReadonlyArray<string> =>
	Arr.sort(Arr.filter(Reflect.ownKeys(o), Pred.isString), Str.Order)

/**
 * Where two values first differ, read structurally, or undefined where they agree: a map's entries and an array's
 * items in their order, an object's fields by name, each pair of objects compared once (a derivation shares its
 * inputs' steps, so a walk of its paths would grow as the paths do).
 */
const differenceOf = (a: unknown, b: unknown): string | undefined => {
	const agreed = new WeakMap<object, WeakSet<object>>()
	const at = (x: unknown, y: unknown, path: string): string | undefined => {
		if (Object.is(x, y)) {
			return undefined
		}
		if (typeof x !== "object" || typeof y !== "object" || x === null || y === null) {
			return path
		}
		const known = agreed.get(x)
		if (known?.has(y) === true) {
			return undefined
		}
		if (known === undefined) {
			agreed.set(x, new WeakSet([y]))
		} else {
			known.add(y)
		}
		if (Object.getPrototypeOf(x) !== Object.getPrototypeOf(y)) {
			return `${path} (of two kinds)`
		}
		if (x instanceof Map && y instanceof Map) {
			const ys = [...y.entries()]
			return x.size !== y.size
				? `${path}.size`
				: firstAmong(
						[...x.entries()],
						([k, v], i) =>
							at(k, ys[i]?.[0], `${path}.key[${i}]`) ??
							at(v, ys[i]?.[1], `${path}.get(${String(k)})`)
					)
		}
		if (x instanceof Set && y instanceof Set) {
			return at([...x], [...y], `${path}.members`)
		}
		if (Arr.isArray(x) && Arr.isArray(y)) {
			return x.length !== y.length
				? `${path}.length`
				: firstAmong(x, (item, i) => at(item, y[i], `${path}[${i}]`))
		}
		const fields = fieldsOf(x)
		return (
			at(fields, fieldsOf(y), `${path} fields`) ??
			firstAmong(fields, (field) =>
				at(Reflect.get(x, field), Reflect.get(y, field), `${path}.${field}`)
			)
		)
	}
	return at(a, b, "props")
}

/** What a case reached at a node, by its decisions. */
const reachedAt = (props: Decided): ReadonlyArray<OracleFeature> => [
	...(Arr.some(props.keys, (k) => k.factors.length > 1)
		? ["a key of several factors" as const]
		: []),
	...(Arr.some(props.keys, (k) => Arr.some(k.factors, (f) => f.alternatives.length > 0))
		? ["a factor with another minimal key" as const]
		: []),
	...(Arr.some([...props.classes.values()], (members) => members.length > 1)
		? ["a class of several columns" as const]
		: []),
	...(Arr.some([...props.fixed.values()], (names) => names.length > 0)
		? ["a fixed column named" as const]
		: []),
	...(props.discriminant.length > 0 ? ["a node of several heading groups" as const] : []),
	...(props.outer.size > 0 ? ["a node reading columns from outside it" as const] : [])
]

/**
 * Each node of `dag`, inputs first, with its properties by the analysis and by the reference, each implementation
 * reading its own properties of the node's inputs under one environment: a difference shows first at the node that
 * makes it.
 */
export const agreeOn = (
	dag: RelDag,
	keyedViews: boolean,
	note: (feature: OracleFeature) => void
): void => {
	const scopes = nodeScopes()
	const env: PropsEnv = {
		scope: (node) => scopes.of(node),
		keyedViews,
		containments: [],
		context: "snapshot",
		scratch: propsScratch()
	}
	const ours = new Fold<RelNode, Props>(function* (node) {
		return logicalPropsOf(node, yield* edgeValues<Props>(node), env)
	})
	const theirs = new Fold<RelNode, ReturnType<typeof referencePropsOf>>(function* (node) {
		return referencePropsOf(node, yield* edgeValues<ReturnType<typeof referencePropsOf>>(node), env)
	})
	for (const node of topoOrder(dag)) {
		const props = ours.of(node)
		const difference = differenceOf(decisionsOf(props), decisionsOf(theirs.of(node)))
		if (difference !== undefined) {
			throw new Error(
				`${node.kind} ${node.id} (keyed views ${String(keyedViews)}) decides apart from the reference at ${difference}`
			)
		}
		for (const feature of reachedAt(props)) {
			note(feature)
		}
	}
}

/** A case of the property: a generated query's sketch and the DAG resolved from it, or a DAG built to reach one
 * situation. */
type OracleCase =
	| { readonly kind: "generated"; readonly sketch: QueryCaseSketch; readonly dag: RelDag }
	| { readonly kind: "built"; readonly dag: RelDag }

/** The DAG a built aim makes over Work. */
const builtOverWork = (make: (q: Ir) => RelNode): Gen<OracleCase> =>
	constant<OracleCase>({
		kind: "built",
		dag: ((q: Ir) => q.build(make(q)).dag)(new Ir(workModel()))
	})

/**
 * A DAG that reaches `feature` on every draw, at one of its nodes: Account and TaskNote read in one region and joined
 * on nothing, a key of two factors; Doubly read binding both its keys, a factor of two minimal keys; rows filtered on
 * a = b, a class of two columns; rows filtered on n = 1, a fixed column; Task's payloads, a union of two heading
 * groups; and a note of each task read laterally, taken under the region's task id, a source reading it from outside.
 */
const oracleAim = (feature: OracleFeature): Gen<OracleCase> => {
	switch (feature) {
		case "a key of several factors":
			return builtOverWork((q) =>
				q.region(
					[
						{ source: q.base("Account"), bind: { id: "account" }, constants: {} },
						{ source: q.base("TaskNote"), bind: { task: "task", note: "note" }, constants: {} }
					],
					conservativeMeta
				)
			)
		case "a factor with another minimal key":
			return constant<OracleCase>({
				kind: "built",
				dag: ((q: Ir) =>
					q.build(
						q.region(
							[{ source: q.base("Doubly"), bind: { id: "id", n: "n", x: "x" }, constants: {} }],
							conservativeMeta
						)
					).dag)(new Ir(doublyModel()))
			})
		case "a class of several columns":
			return builtOverWork((q) => {
				const rows = q.input("rows", [
					["a", int4],
					["b", int4]
				])
				return q.filter(rows, q.eq(q.col(rows, "a"), q.col(rows, "b")))
			})
		case "a fixed column named":
			return builtOverWork((q) => {
				const rows = q.input("rows", [
					["a", int4],
					["n", int4]
				])
				return q.filter(rows, q.eq(q.col(rows, "n"), q.lit(1, int4)))
			})
		case "a node of several heading groups":
			return builtOverWork((q) => payloads(q, "keyed"))
		case "a node reading columns from outside it":
			return builtOverWork((q) => {
				const region = q.b.reserve()
				const task = q.base("Task")
				const notes = q.base("TaskNote")
				const ofTask = q.b.node({
					kind: "Take",
					input: notes,
					orders: [
						{ keys: Arr.map(notes.heading, (h) => ({ column: h.name, dir: "asc" as const })) }
					],
					bound: { kind: "literal", k: 1n },
					correlation: [
						{
							column: statedFieldName("task"),
							expr: q.outerCol(region, "id", q.column(task, "id").type)
						}
					],
					heading: notes.heading,
					loc: undefined,
					meta: conservativeMeta
				})
				return q.regionWith(
					[
						{ source: task, bind: { id: "id" }, constants: {} },
						{ source: ofTask, bind: { note: "note" }, constants: {} }
					],
					conservativeMeta,
					{
						heading: { kind: "bound" },
						id: { kind: "reserved", id: region },
						correlated: [],
						equalities: []
					}
				)
			})
	}
}

/**
 * Every case of `config`, each node's properties by the analysis deciding as the reference's
 * (test/support/reference-props) do, under both readings of a view's keys. Its space is aimed: a steered case whose
 * turn aims at a pending situation is a DAG built to reach it (oracleAim).
 *
 * @limitKind derived
 * @owner test/unit/analysis/logical/props-oracle.fixtures.ts decidesAsTheReferenceOn, each of its properties' search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of one property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 375, a quarter of 1500, the rotating count the property states, unchanged; steered, one case per
 *   situation: each steered case reaches the situation its turn aims at by construction (oracleAim, a DAG for every
 *   situation), and the runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts
 *   Turns), so no situation is pending after as many steered cases as there are situations
 */
export const decidesAsTheReferenceOn = (config: GenConfig, stated: OracleStated): Property =>
	property.explore(
		steeredAtList(
			map(
				followed(queryCaseSketchGen(config), (sketch) => resolveQueryCase(sketch, config)),
				([sketch, resolved]): OracleCase => ({ kind: "generated", sketch, dag: resolved.query.dag })
			),
			Arr.map(stated.situations, (situation) => [situation, oracleAim(situation)] as const)
		),
		{
			needs: {},
			budget: { floor: 375, steered: stated.situations.length },
			situations: stated.situations,
			check: (_, c: Case<OracleFeature>) => (drawn) =>
				Effect.sync(() => {
					agreeOn(drawn.dag, false, (f) => c.note(f))
					agreeOn(drawn.dag, true, (f) => c.note(f))
				}),
			oracle: {
				kind: "second-implementation",
				name: "the reference props (test/support/reference-props), each node's from its own inputs' properties"
			},
			kept: stated.kept,
			kills: stated.kills
		}
	)
