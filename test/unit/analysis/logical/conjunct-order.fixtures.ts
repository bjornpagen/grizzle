/**
 * What the property of conjunct-order.test.ts reads: a union of two reads of Visit, each arm fixing Visit's key `no`,
 * compiled in each order of each arm's conjuncts, and what the analysis says of it in that order: every node's keys and
 * what each rests on, and the names the union fixes `no` to.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import { premiseText } from "#compiler/ir/evidence.ts"
import { analyzeLogical, checkerEvidence, everyNode } from "#compiler/logical/annotate.ts"
import { fixedNameKey, fixedNamesOf } from "#compiler/logical/props.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { param, query, type Rule, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"

const Visit = relation("Visit", { no: int8, seq: int4 }, ["no"])

const S = schema("ConjunctOrder", [Visit], [])

/**
 * How an arm fixes Visit's `no`: its head states it 0, or two equalities of its region fix it, to 0 and 1 (no row), to
 * 0 and the parameter p, or to 1 and p.
 */
type Arm = "head 0" | "0 and 1" | "0 and p" | "1 and p"

/** An arm whose two equalities fix `no`. */
type Conjoined = Exclude<Arm, "head 0">

/** A case: the union's first arm and its second, which fixes `no` by two equalities. */
interface Paired {
	readonly first: Arm
	readonly second: Conjoined
}

export const pairedGen: Gen<Paired> = (s) => ({
	first: s.draw(element(["head 0", "0 and 1", "0 and p", "1 and p"] as const)),
	second: s.draw(element(["0 and 1", "0 and p", "1 and p"] as const))
})

/** The order of an arm's two equalities: as its name states them, or the other way round. */
type Order = "as stated" | "swapped"

/**
 * Every order of a case's arms' equalities, the first arm's then the second's: the first's as stated alone where its
 * head fixes `no`.
 */
export const ordersOf = (c: Paired): ReadonlyArray<readonly [Order, Order]> =>
	Arr.flatMap(
		c.first === "head 0" ? ["as stated" as const] : (["as stated", "swapped"] as const),
		(a) => Arr.map(["as stated", "swapped"] as const, (b) => [a, b] as const)
	)

/** A value an equality fixes `no` to: a literal, or the parameter p. */
type Value = "0" | "1" | "p"

/** The two values each arm's equalities fix `no` to, in the order its name states them. */
const conjoined: Readonly<Record<Conjoined, readonly [Value, Value]>> = {
	"0 and 1": ["0", "1"],
	"0 and p": ["0", "p"],
	"1 and p": ["1", "p"]
}

/** The arm whose head states `no` 0. */
const headZero = (r: Rule<typeof S>) => {
	const { no, seq } = v(Visit, "w")
	return r.match(Visit, { no, seq }).find({ no: 0n, seq })
}

/** The arm `a` of a union over S whose two equalities fix `no`, in the order `order` states them. */
const conjoinedArm = (a: Conjoined, order: Order) => (r: Rule<typeof S>) => {
	const { no, seq } = v(Visit, "w")
	const p = param("p", int8)
	const equal = (value: Value) =>
		value === "p" ? Logic.eq(no, p) : Logic.eq(no, value === "0" ? 0n : 1n)
	const [x, y] = conjoined[a]
	const [one, other] = order === "as stated" ? [x, y] : [y, x]
	return r.match(Visit, { no, seq }).where(equal(one)).where(equal(other)).find({ no, seq })
}

/**
 * The union of the case's arms, each arm's equalities in the order `orders` gives it: the head's arm and an arm of
 * equalities find heads of different types, so each pair is a query of its own.
 */
const unionOf = (c: Paired, orders: readonly [Order, Order]) => {
	const second = conjoinedArm(c.second, orders[1])
	return c.first === "head 0"
		? query(S).rule(headZero).rule(second)
		: query(S).rule(conjoinedArm(c.first, orders[0])).rule(second)
}

/**
 * What the analysis says of the union in one order of its arms' equalities: each node's keys, by its place in the DAG,
 * each with the context and the premises it rests on; and the names the union fixes `no` to, by their identities
 * (fixedNameKey), the first the one its closure names the column by.
 */
interface Reading {
	readonly keys: ReadonlyArray<string>
	readonly names: ReadonlyArray<string>
}

/** The reading of the case's union with its arms' equalities in the order `orders` gives them. */
export const readingOf = (c: Paired, orders: readonly [Order, Order]): Reading => {
	const template = succeeded(
		compileTemplate(unionOf(c, orders), S, testCompile),
		"the union compiles"
	)
	const keys = Arr.flatMap(topoOrder(template.analyzed), (node, i) =>
		Arr.map(
			node.meta.logicalKeys,
			(claim) =>
				`${i} ${node.kind} [${Arr.join(claim.proof.key, ",")}] ${claim.proof.context} {${Arr.join(Arr.map(claim.proof.premises, premiseText), ";")}}`
		)
	)
	const dag = template.programs.checked.dag
	const analysis = succeeded(analyzeLogical(dag, checkerEvidence, everyNode), "the union analyzes")
	const names = Arr.flatMap(topoOrder(dag), (node) => {
		const props = node.kind === "Union" ? analysis.props.get(node) : undefined
		return props === undefined
			? []
			: Arr.map(fixedNamesOf(props).names.get(statedFieldName("no")) ?? [], (named) =>
					fixedNameKey(named.name)
				)
	})
	return { keys, names }
}
