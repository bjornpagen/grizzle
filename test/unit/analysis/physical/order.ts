import { defined } from "@bjornpagen/testing/assert"
import { boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Option, Order, String as Str } from "effect"
import { analyzePhysical, type PhysicalEnv, unplaced } from "#compiler/analysis/physical/analyze.ts"
import type { FixedFacts } from "#compiler/analysis/physical/props.ts"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { ExprId, type NodeId, ParamId } from "#compiler/core/ids.ts"
import { relNode, topoOrder, unchangedEdges } from "#compiler/ir/dag.ts"
import { builtExpr, type ScalarExpr } from "#compiler/ir/expr.ts"
import type { RelDag, Roots, ValidDag } from "#compiler/ir/rel.ts"
import { analyzeLogical, everyNode, queryEvidence } from "#compiler/logical/annotate.ts"
import { conjuncts, type Fixed, type NamedValue } from "#compiler/logical/props.ts"
import { nativeOp } from "#compiler/scalar/compute/registry.ts"
import { rebuildDag } from "#test/support/dag.ts"
import { Ir } from "#test/support/fixtures/ir/build.ts"
import { workModel } from "#test/support/fixtures/ir/work.ts"
import { andOp } from "#test/support/oracle/gen/ops.ts"
import { provedKeys } from "#test/support/unit/analysis/physical/support.ts"

/**
 * The order of a filter's conjuncts is no part of what it means, so neither analysis may read it: a column two
 * conjuncts fix is fixed to both values, whichever is written first. reversedConjuncts writes a DAG's every filter in
 * the other order, and claimsOf states what both analyses claim of each node, by its label, as text, without the
 * justifications and derivations, which name the conjunct a claim was found by.
 */

/** A conjunction with its operands in the other order, at every depth, each under its own label. */
const reversedAnd = (e: ScalarExpr): ScalarExpr => {
	if (e.kind !== "op" || nativeOp(e.op)?.fn !== "and") {
		return e
	}
	const { pgType: _lowered, ...spec } = e
	return builtExpr({ ...spec, args: Arr.reverse(Arr.map(e.args, reversedAnd)) }, e.id)
}

/** The DAG with every filter's conjuncts in the other order, every node above one rebuilt under its own label. */
export const reversedConjuncts = <R extends Roots>(dag: ValidDag<R>): ValidDag<R> =>
	rebuildDag(dag, (node, inputs) => {
		if (inputs.kind === "Filter") {
			return relNode(node.id, { ...inputs, pred: reversedAnd(inputs.pred) })
		}
		return unchangedEdges(node, inputs) ? node : relNode(node.id, inputs)
	})

/** Whether an expression reads no column of `input`: a value fixed per evaluation of a filter over it. */
const fixedOver = (e: ScalarExpr, input: NodeId): boolean => !e.deps.nodes.includes(input)

/**
 * The twin of a filter's equality between a column of its input and a value fixed per evaluation: the column equated
 * with a parameter of its type of its own as well, labelled apart, so the filter fixes the column to two values.
 */
const twinOf = (c: ScalarExpr, input: NodeId): ReadonlyArray<ScalarExpr> => {
	if (c.kind !== "op" || nativeOp(c.op)?.fn !== "eq") {
		return []
	}
	const [a, b] = c.args
	const column =
		a?.kind === "column" && b !== undefined && fixedOver(b, input)
			? a
			: b?.kind === "column" && a !== undefined && fixedOver(a, input)
				? b
				: undefined
	if (column === undefined || column.column.node !== input) {
		return []
	}
	const twin = builtExpr(
		{
			kind: "param",
			param: ParamId(`${c.id} twin`),
			role: "compare",
			args: [],
			type: column.type,
			nonNull: "codec"
		},
		ExprId(`${c.id} twin value`)
	)
	const { pgType: _lowered, ...spec } = c
	return [builtExpr({ ...spec, args: [column, twin] }, ExprId(`${c.id} twin`))]
}

/**
 * The DAG with every filter's equality of a column to a value fixed per evaluation doubled by its twin (twinOf), the
 * filter's predicate the conjunction of its own and the twins, so each such column is fixed to two values.
 */
export const twiceFixed = <R extends Roots>(dag: ValidDag<R>): ValidDag<R> =>
	rebuildDag(dag, (node, inputs) => {
		const twins =
			inputs.kind === "Filter"
				? Arr.flatMap(conjuncts(inputs.pred), (c) => twinOf(c, inputs.input.id))
				: []
		if (inputs.kind !== "Filter" || twins.length === 0) {
			return unchangedEdges(node, inputs) ? node : relNode(node.id, inputs)
		}
		const pred = builtExpr(
			{
				kind: "op",
				form: "fixed",
				op: andOp,
				args: [inputs.pred, ...twins],
				type: inputs.pred.type,
				nonNull: "strict",
				volatility: "immutable"
			},
			ExprId(`${inputs.pred.id} twins`)
		)
		return relNode(node.id, { ...inputs, pred })
	})

/** Whether some filter of the DAG has two conjuncts, the order reversedConjuncts turns. */
export const hasTwoConjuncts = (dag: RelDag): boolean =>
	Arr.some(topoOrder(dag), (n) => n.kind === "Filter" && conjuncts(n.pred).length > 1)

/** A value a column is fixed to, as text: a literal by its equality key, a parameter, an outer column, a computation. */
const valueText = (f: Fixed): string => {
	switch (f.kind) {
		case "literal":
			return `literal ${f.key}`
		case "param":
			return `param ${f.param}`
		case "outer":
			return `outer ${f.node}.${f.column}`
		case "expr":
			return "computed"
	}
}

const sortedText = (items: ReadonlyArray<string>): string =>
	Arr.join(Arr.sort(items, Str.Order), "; ")

const keysText = (keys: ReadonlyArray<ReadonlyArray<string>>): string =>
	sortedText(Arr.map(keys, (k) => Arr.join(Arr.sort(k, Str.Order), ",")))

const fixedText = <F>(
	fixed: ReadonlyMap<string, ReadonlyArray<F>>,
	value: (f: F) => string
): string =>
	sortedText(
		Arr.map([...fixed], ([column, values]) => `${column} = ${sortedText(Arr.map(values, value))}`)
	)

/** What the physical analysis claims of each node: its keys, its fixed columns' values, its bound and uniqueness. */
const physicalClaims = (dag: RelDag, env: PhysicalEnv): ReadonlyArray<string> => {
	const analysis = analyzePhysical(dag, env)
	return Arr.map(analysis.order, (node) => {
		const p = analysis.of(node).props
		const fixed: ReadonlyMap<string, FixedFacts> = p.fixed
		return `physical ${node.id} ${node.kind}: keys [${keysText(provedKeys(p))}], fixed [${fixedText(fixed, (f) => valueText(f.fixed))}], at most ${p.maxCard.kind === "atMost" ? String(p.maxCard.rows) : "unbounded"}, ${p.uniqueness.kind}, ${p.realization}`
	})
}

/** What the logical analysis claims of each node: its keys, its cardinality and its fixed columns' names. */
const logicalClaims = <R extends Roots>(dag: ValidDag<R>): ReadonlyArray<string> => {
	const analysis = analyzeLogical(dag, queryEvidence, everyNode)
	if (!analysis.ok) {
		return [`logical refusal: ${analysis.error.message}`]
	}
	return Arr.map(topoOrder(dag), (node) => {
		const p = defined(analysis.value.props.get(node), "the node's properties, kept")
		return `logical ${node.id} ${node.kind}: keys [${keysText(
			Arr.map(p.keys, (k) => k.key)
		)}], ${p.card}, fixed [${fixedText(p.fixed, (v: NamedValue) => valueText(v.name))}]`
	})
}

/** Every claim both analyses make of the DAG's nodes, in label order. */
export const claimsOf = <R extends Roots>(
	dag: ValidDag<R>,
	env: PhysicalEnv
): ReadonlyArray<string> =>
	Arr.sort([...physicalClaims(dag, env), ...logicalClaims(dag)], Order.String)

/** Whether a node of the DAG holds a column the physical analysis fixes to two values. */
export const fixedTwice = (dag: RelDag, env: PhysicalEnv): boolean => {
	const analysis = analyzePhysical(dag, env)
	return Arr.some(analysis.order, (node) =>
		Arr.some([...analysis.of(node).props.fixed.values()], (facts) => facts.length > 1)
	)
}

/**
 * A filter's values cross its equalities of columns in any order too: a column equated with one fixed to a value is
 * fixed to that value, through a chain of equalities, whichever conjunct is written first (rules.ts closeFixed). A
 * chain: rows of three uuid columns a, b and c, a fixed to a literal or a parameter and each next column equated with
 * the one before, `length` equalities long, the conjuncts written in `order` (0 the value's, i the equality of the i-th
 * column with the one before), each equality its columns either way (`flipped`).
 */
interface Chain {
	readonly length: 1 | 2
	readonly value: "literal" | "param"
	readonly order: ReadonlyArray<number>
	readonly flipped: ReadonlyArray<boolean>
}

/** What the chain property reaches. */
export type ChainFeature =
	| "a value carried across an equality of columns"
	| "a value carried through two equalities"
	| "an equality written before the value it carries"

const chainColumns = Arr.map(["a", "b", "c"], statedFieldName)

/** Every order of the indices below `n`: each order of those below n - 1, with n - 1 put at each place in it. */
const ordersBelow = (n: number): Arr.NonEmptyReadonlyArray<ReadonlyArray<number>> =>
	n === 0
		? [[]]
		: Arr.flatMap(ordersBelow(n - 1), (rest) =>
				Arr.prepend(
					Array.from({ length: n - 1 }, (_, at) => [
						...rest.slice(0, at + 1),
						n - 1,
						...rest.slice(at + 1)
					]),
					[n - 1, ...rest]
				)
			)

export const chainGen: Gen<Chain> = (source) => {
	const length = source.draw(element([1, 2] as const))
	return {
		length,
		value: source.draw(element(["literal", "param"] as const)),
		order: source.draw(element(ordersBelow(length + 1))),
		flipped: Array.from({ length }, () => source.draw(boolean))
	}
}

/** The values the physical analysis fixes each of the chain's columns to over its filter, as text, by column. */
export const chainFixed = (chain: Chain): ReadonlyArray<readonly [string, string]> => {
	const model = workModel()
	const uuid = model.type("Task", "id")
	const q = new Ir(model)
	const rows = q.input(
		"rows",
		Arr.map(chainColumns, (name) => [name, uuid] as const)
	)
	const value =
		chain.value === "literal"
			? q.lit("5eeda101-7c3e-4a1b-9d2f-0e5c7a9b3d1f", uuid)
			: q.param("p", uuid, "compare")
	const columnAt = (i: number): ScalarExpr =>
		q.col(rows, defined(chainColumns[i], "a chain column"))
	const conjunct = (i: number): ScalarExpr =>
		i === 0
			? q.eq(q.col(rows, "a"), value)
			: chain.flipped[i - 1] === true
				? q.eq(columnAt(i - 1), columnAt(i))
				: q.eq(columnAt(i), columnAt(i - 1))
	const [first, ...rest] = Arr.map(chain.order, conjunct)
	const pred = Arr.reduce(rest, defined(first, "the first conjunct"), (written, c) =>
		q.op("and", [written, c])
	)
	const analysis = analyzePhysical(q.build(q.filter(rows, pred)).dag, {
		context: "snapshot",
		catalog: model.fixture.catalog,
		realization: unplaced,
		roots: "result"
	})
	const filter = defined(
		Arr.findFirst(analysis.order, (node) => node.kind === "Filter").pipe(Option.getOrUndefined),
		"the chain's filter"
	)
	const fixed = analysis.of(filter).props.fixed
	return Arr.map(
		chainColumns.slice(0, chain.length + 1),
		(column) =>
			[column, sortedText(Arr.map(fixed.get(column) ?? [], (f) => valueText(f.fixed)))] as const
	)
}
