import {
	flatMapNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { CompletedOrder, Heading, HeadingGroup, NodeOf, RelNode } from "#compiler/ir/rel.ts"
import {
	type ColumnEqualities,
	type Env,
	equalitiesOver,
	factSetCore,
	headingFacts,
	headingTargets,
	heldUnder,
	type LowerContext,
	type NodeLowerer,
	noRestriction,
	targetFacts
} from "#compiler/lower/conservative/context.ts"
import { type OrderTotality, orderItemsOf } from "#compiler/lower/conservative/take/order.ts"
import {
	type ArmColumns,
	type ArmSource,
	armsColumns
} from "#compiler/lower/conservative/union/arms.ts"
import type { ShapeFacts } from "#compiler/lower/shapes/share/physical.ts"
import {
	type Among,
	isSetBody,
	type Expr,
	type OperandBody,
	type OperandSelect,
	type OrderItem,
	type Select,
	type SelectCore,
	type Limit
} from "#compiler/sql/ast.ts"
import {
	asOperand,
	asSetArm,
	conjunction,
	core,
	operandSelect,
	operandUnionAll,
	orderedLimit,
	provedCore,
	select,
	setBodyOf,
	setOp,
	unionAll
} from "#compiler/sql/build.ts"
import { withAmong } from "#compiler/sql/identity.ts"

/**
 * One arm of a union as its statement reads it (ArmSource), and the condition and memberships (sql/ast.ts Among) its
 * rows are those of.
 */
interface RestrictedArm extends ArmSource {
	readonly where: Expr | undefined
	readonly among: ReadonlyArray<Among>
}

/**
 * One arm read in `env` as a derived table, its rows those `restriction` keeps: each column it names equal to its
 * value, by the arm's column of that name, on `heading`.
 */
const restrictedArm = (
	cx: LowerContext,
	node: RelNode,
	heading: Heading,
	env: Env,
	restriction: ColumnEqualities
): RestrictedArm => {
	const source = cx.source(node, env)
	/** What the arm holds itself (context.ts heldUnder) it is read at already, so the arm restates none of it. */
	const held = heldUnder(env, node, restriction)
	const kept = equalitiesOver(
		cx,
		heading,
		source.map,
		restriction.filter((e) => !held.includes(e))
	)
	return { node, source, where: conjunction(kept.conditions), among: kept.among }
}

/**
 * One arm projected onto its set operation's heading, in its order, by `columns`, the arms' columns as they agree on
 * every column's PostgreSQL type (union/arms.ts armsColumns), its rows those its restriction keeps, under `form`.
 */
const armBody = (
	arm: RestrictedArm,
	columns: (arm: ArmSource) => ArmColumns,
	form: ArmForm
): SelectCore => {
	const { targets } = columns(arm)
	return withAmong(
		form === "certified"
			? provedCore("certified", targets, [arm.source.item], arm.where)
			: core(targets, [arm.source.item], arm.where),
		arm.among
	)
}

/**
 * How the arms of one heading group combine read inside a statement: UNION where the union's boundary is realized
 * `distinct`; UNION ALL under the physical analysis's proof that its arms are unique and pairwise disjoint
 * (`certified`, R17.unionAll); or UNION ALL as an operand, where no consumer observes its repeats.
 */
type ArmForm = "union" | "certified" | "operand"

const armForm = (facts: ShapeFacts, union: NodeOf<"Union">): ArmForm =>
	facts.realization(union) === "distinct"
		? "union"
		: facts.unique(union) === undefined
			? "operand"
			: "certified"

/**
 * arm1 <op> arm2 <op> ..., left-associated, under `form`: one set operation, each nested set operation a parenthesized
 * arm. A certified UNION ALL's arms are sets, as its proof states.
 */
const chain = (form: ArmForm, bodies: NonEmptyReadonlyArray<OperandBody>): OperandBody => {
	switch (form) {
		case "union":
			return setOp("UNION", mapNonEmpty(bodies, asOperand))
		case "certified":
			return unionAll(
				"certified",
				mapNonEmpty(bodies, (b) => asSetArm(setBodyOf(b, "a certified UNION ALL arm")))
			)
		case "operand":
			return operandUnionAll(mapNonEmpty(bodies, asOperand))
	}
}

/**
 * The heading groups of a union concatenated by UNION ALL, disjoint by their discriminant literals: under that proof
 * when every group is a set, as an operand when one is.
 */
const groupsConcatenated = (groups: NonEmptyReadonlyArray<OperandBody>): OperandSelect => {
	const sets = groups.filter(isSetBody)
	return isNonEmpty(sets) && sets.length === groups.length
		? select(unionAll("disjoint", mapNonEmpty(sets, asSetArm)))
		: operandSelect(operandUnionAll(mapNonEmpty(groups, asOperand)))
}

/**
 * A union read inside a statement, on its heading: the common heading when it has several groups (valid DAG). Each
 * group's arms combine under armOperator, a lone arm realized `distinct` being a set of facts of its own
 * (conservative/context.ts factSetCore), its floats no merge's, which the checker gives a union's arm only beside
 * another arm of its group (check/merge.ts); the groups then concatenate by UNION ALL, because their discriminant literals differ and the discriminant is among the
 * common fields, so no row of one group equals a row of another. This is the UNION ALL of the common
 * fields plus the discriminant that a bounded union consumed inside a statement is.
 *
 * Unions, heterogeneous ones included: pipeline heading groups, never pad.
 *
 * A union whose arms share a heading is an ordinary set union: UNION where its boundary is realized `distinct`, UNION ALL
 * where the placement proved its arms unique and pairwise disjoint (R17.unionAll) or no consumer observes
 * its repeats. A union whose arms differ in heading is their disjoint union, tagged by a literal
 * discriminant every arm binds, with differing literal tuples for arms of different headings: arms of
 * different heading groups never share a row of the common heading, so the groups are concatenated with UNION ALL.
 *
 * Delivered to the host it is one statement per heading group, in one pipelined batch inside one snapshot, each
 * optimized alone. A bound over the union takes k per group in the common completed order, a page k + 1,
 * and the runtime merges: the first n of the union lie among the first n of each group. Consumed inside a
 * statement, as the queue's `pick` consumes `claimable`, the bounded union is lowered in SQL: a UNION ALL
 * of the common fields plus the discriminant (unionLowerer), ORDER BY the completed order and LIMIT k (the take's own
 * lowering), then a join back per heading group for its own fields. That join back is the SemiJoin the
 * checker builds when a match narrows the bounded union by its discriminant (check/checker.ts #narrow): the group's
 * arms semi-joined to the take on every common field, which the take's order completion proved a key, so it is lowered
 * as any SemiJoin. No statement ever pads a column with a typed NULL.
 */
export const unionLowerer =
	(facts: ShapeFacts): NodeLowerer<"Union"> =>
	(node, cx, env) =>
		keyedUnion(facts, node, cx, env, env.restricted.get(node) ?? noRestriction)

/**
 * A union read inside a statement (unionLowerer), its rows those `restriction` keeps, inside every arm: each column it
 * names equal to its value in each arm, by the arm's column of that name, so each arm is read at those values alone,
 * as a union computed at its key set reads it (lower/shapes/share/keyed.ts KeyedLowering atKeys); PostgreSQL moves no
 * join of its reader into a UNION's arms, so the union read whole and joined
 * beside reads every row of every arm. A row of the union is a row of an arm, so the union of each arm at the values
 * is the union at them.
 */
export const keyedUnion = (
	facts: ShapeFacts,
	node: NodeOf<"Union">,
	cx: LowerContext,
	env: Env,
	restriction: ColumnEqualities
): OperandSelect => {
	const form = armForm(facts, node)
	const groups = mapNonEmpty(node.groups, (g) =>
		mapNonEmpty(g.arms, (arm) => restrictedArm(cx, arm, node.heading, env, restriction))
	)
	/** Every group's arms are arms of the one UNION ALL that concatenates the groups. */
	const columns = armsColumns(
		cx,
		node.heading,
		flatMapNonEmpty(groups, (arms) => arms)
	)
	const group = (arms: NonEmptyReadonlyArray<RestrictedArm>): OperandBody => {
		const [only, ...others] = arms
		if (others.length > 0) {
			return chain(
				form,
				mapNonEmpty(arms, (arm) => armBody(arm, columns, form))
			)
		}
		const targets =
			node.groups.length > 1 ? columns(only).targets : headingTargets(node.heading, only.source.map)
		switch (form) {
			case "union":
				return withAmong(
					factSetCore(targetFacts(node.heading, targets), [only.source.item], only.where),
					only.among
				)
			case "certified":
				return withAmong(
					provedCore("certified", targets, [only.source.item], only.where),
					only.among
				)
			case "operand":
				return withAmong(core(targets, [only.source.item], only.where), only.among)
		}
	}
	return groupsConcatenated(mapNonEmpty(groups, group))
}

/**
 * A bounded union consumed inside a statement with each arm bounded first: the
 * input of the take's own ORDER BY and LIMIT k is the union of each arm's first k under the take's order. Under a total
 * order the first k of a union lie among the first k of each arm, since a row among the union's first k has at most
 * k - 1 rows of the union before it, and so at most k - 1 rows of its own arm; the take therefore selects the same k
 * rows from either input. Each arm is read on the union's heading, as unionLowerer reads it, and deduplicated there
 * first unless the facts key it on that heading, so its first k are k distinct rows; the arms then combine exactly as
 * unionLowerer combines them, by armOperator within a heading group and UNION ALL across groups. So each arm is an
 * ORDER BY ... LIMIT k of its own, which an index on the arm's order serves as a seek that stops after k rows: each of
 * the work queue's claimable arms reads the workload index (kind, slot, key) from its start key. A column the arm fixes
 * to a literal, the queue's `wrap` and the discriminant, is a constant of the arm's sort, which PostgreSQL drops.
 * `total` is whether the order's own keys are total over the union, as the take's ORDER BY states it; where partial,
 * the heading completes each arm's order as it completes the take's. `limit` gives k, asked once the arms are lowered, so
 * a parameter bound takes its placeholder after the arms' own, as it does over the plain union.
 */
/** A level's ORDER BY and its LIMIT `k`, its order read from an index (AccessTag `ordered`, a take's). */
const orderedBy = (
	orderBy: ReadonlyArray<OrderItem>,
	k: Expr
): { readonly orderBy: ReadonlyArray<OrderItem>; readonly limit: Limit } => ({
	orderBy,
	limit: orderedLimit("take seek", orderBy, k)
})

export const armBoundedUnion = (
	cx: LowerContext,
	facts: ShapeFacts,
	union: NodeOf<"Union">,
	order: CompletedOrder,
	total: OrderTotality,
	limit: () => Expr,
	env: Env
): OperandSelect => {
	const form = armForm(facts, union)
	const columns = union.heading.map((c) => c.name)
	const read = mapNonEmpty(union.groups, (g) =>
		mapNonEmpty(g.arms, (node): ArmSource => ({ node, source: cx.source(node, env) }))
	)
	const columnsOf = armsColumns(
		cx,
		union.heading,
		flatMapNonEmpty(read, (group) => group)
	)
	const arms = mapNonEmpty(read, (group) =>
		mapNonEmpty(group, (arm) => ({ ...arm, ...columnsOf(arm) }))
	)
	const k = limit()
	/**
	 * The arm's ORDER BY reads its delivered columns, which a DISTINCT arm requires: its targets, one per column of the
	 * union's heading. An arm its columns key is read as it is; any other a set of facts (conservative/context.ts
	 * factSetCore).
	 */
	const bounded = (arm: (typeof arms)[number][number]): Select => ({
		...select(
			facts.keyedBy(arm.node, columns) === undefined
				? factSetCore(targetFacts(union.heading, arm.targets), [arm.source.item], undefined)
				: provedCore("certified", arm.targets, [arm.source.item], undefined)
		),
		...orderedBy(
			orderItemsOf(order, union.heading, arm.delivered, { leading: [], total, fixed: [] }),
			k
		)
	})
	return groupsConcatenated(mapNonEmpty(arms, (group) => chain(form, mapNonEmpty(group, bounded))))
}

/**
 * The rows of one heading group delivered to the host or joined back, on the group's own heading. A delivered group is
 * observed by the program's result, so its arms deduplicate unless the facts prove them unique and disjoint: one arm
 * proved unique, or a union realized plain and proved unique on the common heading, which the group's wider heading
 * then also keys.
 */
export const groupRows = (
	cx: LowerContext,
	union: NodeOf<"Union">,
	g: HeadingGroup,
	env: Env,
	facts: ShapeFacts
): Select => {
	const [only, ...others] = g.arms
	if (others.length === 0) {
		const source = cx.source(only, env)
		return select(
			facts.unique(only) === undefined
				? factSetCore(headingFacts(g.heading, source.map), [source.item], undefined)
				: provedCore("certified", headingTargets(g.heading, source.map), [source.item], undefined)
		)
	}
	const form: ArmForm =
		facts.realization(union) === "plain" && facts.unique(union) !== undefined
			? "certified"
			: "union"
	const arms = mapNonEmpty(g.arms, (arm) => restrictedArm(cx, arm, g.heading, env, noRestriction))
	const columns = armsColumns(cx, g.heading, arms)
	return select(
		setBodyOf(
			chain(
				form,
				mapNonEmpty(arms, (arm) => armBody(arm, columns, form))
			),
			"a heading group's set union"
		)
	)
}
