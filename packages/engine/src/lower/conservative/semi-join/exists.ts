import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	dedupeNonEmpty,
	extendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { ScalarExpr } from "#compiler/ir/expr.ts"
import type { ColumnPair, ExistenceTest, Heading, NodeOf, RelNode } from "#compiler/ir/rel.ts"
import { pairOf, patternColumnsOf, patternSidesOf } from "#compiler/logical/join-condition.ts"
import { disjuncts } from "#compiler/logical/props.ts"
import {
	type AmongRows,
	type ColumnEqualities,
	columnIn,
	type ColumnMap,
	type CteTable,
	definedAtFirstUse,
	type Env,
	equalitiesOver,
	equalTo,
	extendEnv,
	headingTargets,
	type LowerContext,
	type SublinkContext,
	namedAtFirstUse,
	namedMap,
	nodeLabel,
	noRestriction,
	outputNames,
	refuseGap,
	restrictsInside,
	withLeading
} from "#compiler/lower/conservative/context.ts"
import { lowerExpr } from "#compiler/lower/conservative/expr/index.ts"
import { keySetCore, noRowKeys, type RowKeys } from "#compiler/lower/conservative/keys.ts"
import { fencedRead, headingRead } from "#compiler/lower/conservative/step/index.ts"
import type { ConservativeOptions } from "#compiler/lower/conservative/types.ts"
import { rightAtLeft } from "#compiler/lower/optimize/cte-policy/index.ts"
import { columnType } from "#compiler/runtime/lower/columns.ts"
import type {
	Cte,
	Expr,
	FromSource,
	OperandSelect,
	Select,
	SetCore,
	Target
} from "#compiler/sql/ast.ts"
import {
	and,
	asc,
	call,
	col,
	cteRefAs,
	type DefinedCte,
	definedRefAs,
	derived,
	distinctCore,
	eq,
	exists,
	keyedRead,
	keyedSet,
	lit,
	not,
	notExists,
	operandSelect,
	or,
	rowCount,
	select,
	simpleSelect,
	subquery,
	target,
	targetAs,
	setOperation,
	types,
	unionAll,
	windowOf
} from "#compiler/sql/build.ts"
import { withAmong } from "#compiler/sql/identity.ts"
import { namedQuery } from "#compiler/sql/naming.ts"

/** The one target of a witness's query: the test asks only whether a row is there. */
const one = [target(lit.int(1, types.integer))] as const

/**
 * The existence test shared by SemiJoin, AntiJoin and MarkJoin: the left input filtered by EXISTS or NOT EXISTS over
 * the right input under its condition (existenceOf), or every left row beside that EXISTS as its mark (testedSet).
 *
 * Inside a recursive step, a right side that reads the feedback cannot sit in EXISTS: PostgreSQL refuses a recursive
 * reference inside a subquery expression (42P19). A semi-join is positive and monotone in its right
 * input, so it lowers there as a join whose SELECT DISTINCT over the left heading supplies the semi-join's set
 * semantics; the witness columns are never selected, so they do not contribute. An anti-join over the
 * feedback is negation of the current fixed point, refused by recursive/ before the step is lowered and
 * here again for any path that reaches this point.
 *
 * A right side read at its left side's values (cte-policy rightAtLeft) is lowered where `place` places it at them (the
 * optimized lowering's restriction walk, lower/shapes/semi-join atRowWalk, each node it reaches lowered there at them,
 * never read from a set the statement derives once; the conservative lowering's, where it stands, a lowering that
 * derives nothing once), in one of two forms the IR decides (rightAtLeft `at`), each bounded where the other is not.
 * One that holds no set at the left row is read per left row, a step correlated inside it: its rows at the left row,
 * the join's equalities inside the step as outer references and the test's own condition empty, read apart by the one
 * printer of a step (lower/conservative/step fencedRead), `[NOT] EXISTS (SELECT 1 FROM (SELECT … FROM (<right>) AS r
 * WHERE r.k = l.k OFFSET 0) AS s)`. PostgreSQL never pulls a sublink whose FROM reads the outer query up into a join
 * (src/backend/optimizer/plan/subselect.c convert_EXISTS_sublink_to_join: past its WHERE, a sub-select that refers to a
 * Var of the parent query is refused, :1681 at REL_19_0), so the test is a subplan PostgreSQL plans once, its right
 * side planned apart with the join columns fixed as parameters, and runs per left row, as many probes as the left
 * side's reader reads rows: a take of a queue's head stops at it. In a bare EXISTS it pulls such a right side up into
 * the semi- or anti-join and plans the parameterizations of every subset of its relations by the left side's: on
 * edullm's ledger grade write (KDL-runtime, grizzle 3821324d3), an anti-join on six key columns over a right side of 56
 * relations planned in 17 s, and the statement's 32 such reads past 8.5 minutes and 43.8 GB, find_param_path_info its
 * time. One that holds a set is read once at the left side's keys (atLeftKeys), where per left row it would derive
 * that set again for each, and one that also reads its left row once at each tuple of the left columns it reads
 * (perKey). Navigation decides the same read of a rule statement's relational filters on the IR
 * (analysis/theory/navigate.ts `#filtered`, a Step node); this test decides it on the IR too, at lowering for every
 * other existence, because a semi-join's right side reads nothing of its left (ir/rel.ts SemiJoin `right`, on which the
 * key kernel's semi-join facts rest), so no IR Step can carry the join's equalities into it; what the statement is for
 * (`readsWhole`) is the lowering's.
 */
export const existenceTest = (
	cx: LowerContext,
	env: Env,
	node: ExistenceTest,
	place: AtLeft,
	keysOf: KeysOf
): Select => {
	const feedback = cx.readsFeedback(node.right)
	if (feedback && node.kind !== "SemiJoin") {
		return refuseGap(nodeLabel(node), {
			kind: "feedbackJoin",
			join: node.kind === "AntiJoin" ? "anti" : "mark"
		})
	}
	const driver = patternDriver(node)
	if (driver !== undefined) {
		return patternMajor(cx, env, node, driver, place)
	}
	const at = feedback || readsWhole(cx.options.subject) ? undefined : rightAtLeft(node)
	const holding = cx.openCtes<"left" | "right">()
	if (at?.at === "keys" && holding.kind === "query") {
		return atLeftKeys(cx, env, node, at.pairs, place, holding.table)
	}
	if (at?.at === "set" && !isNonEmpty(env.restricted.get(node) ?? noRestriction)) {
		return setTest(cx, env, node, at.pairs, keysOf)
	}
	const left = cx.source(node.left, env)
	/** The right side sees the left's columns too: it may be correlated with them through outer references. */
	const rightEnv = extendEnv(env, [[node.left.id, left.map]])
	/**
	 * The restriction a reader placed on a test its lowering holds at its left side's keys elsewhere (context.ts
	 * restrictsInside), kept here over the left side's rows, which this lowering reads whole or joins to the feedback.
	 */
	const kept = equalitiesOver(
		cx,
		cx.narrowing.heading(node.left),
		left.map,
		restrictsInside(node) ? (env.restricted.get(node) ?? noRestriction) : noRestriction
	)
	if (feedback) {
		/** Over the feedback the right side is joined. */
		const right = cx.sourcePerValue(
			node.right,
			rightEnv,
			cx.freeRefs(node.right).has(node.left.id) ? "repeating" : "none"
		)
		return select(
			withAmong(
				cx.setOf(
					node,
					headingTargets(node.heading, left.map),
					[left.item, right.item],
					[...conditionAt(cx, env, node, left.map, right.map, node.on, noPair), ...kept.conditions]
				),
				kept.among
			)
		)
	}
	const witness: Witness = (inside, condition) => {
		if (at === undefined) {
			const right = inside.source(node.right, rightEnv)
			return simpleSelect(one, [right.item], condition(inside, right.map, noPair))
		}
		/** Each pair the right side is read at, and its entry of the restriction (its right column at the left row's). */
		const entries = at.pairs.map((p) => ({
			pair: p,
			entry: { column: p.right, value: equalTo(columnIn(left.map, p.left)) }
		}))
		const placed = place(
			inside,
			node.right,
			rightEnv,
			entries.map((e) => e.entry)
		)
		/** A pair the right side holds at the left row itself (context.ts heldUnder), its condition's no more. */
		const held: HeldPair = (p) =>
			entries.some(
				(e) => e.pair.left === p.left && e.pair.right === p.right && placed.held.includes(e.entry)
			)
		const right = inside.source(node.right, placed.env)
		const heading = inside.narrowing.heading(node.right)
		return withLeading(
			simpleSelect(
				one,
				[
					inside.wrap(
						headingRead(heading, right.map, right.item, condition(inside, right.map, held), []),
						heading,
						{ kind: "node", node: node.id }
					).item
				],
				[]
			),
			placed.ctes
		)
	}
	return select(
		withAmong(
			testedSet(
				cx,
				node,
				left.map,
				[left.item],
				existenceOf(cx, env, node, left.map, witness),
				kept.conditions
			),
			kept.among
		)
	)
}

/**
 * The side of an existence test whose rows hold the patterns its condition matches, a relation parameter's
 * Text.patternColumn read as a match's pattern (ir/expr.ts `callMatch` over a column): `left` or `right`, or none where
 * no conjunct matches such a column. A condition matching both sides' patterns is refused (`patternOrder`
 * `bothSides`): no order reads each list's patterns one at a time.
 */
const patternDriver = (node: ExistenceTest): "left" | "right" | undefined => {
	const sides = patternSidesOf(node.on, node.left.id, node.right.id)
	if (sides.size > 1) {
		return refuseGap(nodeLabel(node), { kind: "patternOrder", where: "bothSides" })
	}
	return sides.has("right") ? "right" : sides.has("left") ? "left" : undefined
}

/**
 * An existence test whose condition matches a relation parameter's patterns (patternDriver), read pattern by pattern,
 * so PostgreSQL compiles each pattern once per call whatever the list's length: three sets, derived once,
 *
 *   WITH l AS MATERIALIZED (SELECT <left>, row_number() OVER () AS n FROM <left>),
 *     r AS MATERIALIZED (<right>),
 *     w AS MATERIALIZED (SELECT DISTINCT x.n FROM <the patterns' side> AS d,
 *       LATERAL (SELECT ... FROM <the other side> AS o WHERE <condition> OFFSET 0) AS x)
 *   SELECT l.* FROM l, w WHERE w.n = l.n                                  -- a semi-join
 *   SELECT l.* FROM l WHERE NOT EXISTS (SELECT 1 FROM w WHERE w.n = l.n)  -- an anti-join
 *
 * the left side's rows numbered, each once, at the restriction a reader placed on the test (as atLeftKeys reads it);
 * the right side whole; and W, the numbers of the left rows some right row meets under the whole condition, the side
 * that holds the patterns read first and the other side read per row of it, apart (a LATERAL subquery with an OFFSET,
 * which PostgreSQL neither pulls up nor reorders), so each pattern is tested against every row it meets before the
 * next is read. PostgreSQL keeps 32 compiled regexes a backend (src/backend/utils/adt/regexp.c MAX_CACHED_RES, an LRU),
 * and a test read row by row against a list of more than 32 compiled each again at every row: TimeBack's 79 orgId
 * patterns over a tests list, about 7.4 µs a test where the match is 1.2. A semi-join joins its left rows to W by
 * their numbers, each once as W's are DISTINCT; an anti-join keeps the rows W lacks, an anti join PostgreSQL reads
 * once; a mark join is the two, each row marked true or false. A semi-join's EXISTS over W would be a subplan run per
 * left row, each run a scan of W. The numbers are the left CTE's, fixed once it is derived, so a row's identity needs
 * no equality of its columns.
 *
 * Every set is the query's own (CteHolding `query`): inside a sub-link the test would be derived again at each outer
 * row, each pattern compiled again with it, and is refused (`patternOrder` `sublink`); an enclosing test whose right
 * side holds this one reads it at its left side's keys, as a set (cte-policy holdsAtRow). A right side that reads its
 * left row (ir/rel.ts SemiJoin `right`) is no set apart from it, and is refused (`rightReadsLeft`).
 */
const patternMajor = (
	cx: LowerContext,
	env: Env,
	node: ExistenceTest,
	driver: "left" | "right",
	place: AtLeft
): Select => {
	const holding = cx.openCtes<"left" | "right" | "witness">()
	if (holding.kind !== "query") {
		return refuseGap(nodeLabel(node), { kind: "patternOrder", where: "sublink" })
	}
	if (cx.freeRefs(node.right).has(node.left.id)) {
		return refuseGap(nodeLabel(node), { kind: "patternOrder", where: "rightReadsLeft" })
	}
	const table = holding.table
	const origin = { kind: "node", node: node.id } as const
	const leftHeading = cx.narrowing.heading(node.left)
	const number = { ...call("row_number", []), over: windowOf([], []) }
	const placed = env.restricted.get(node) ?? noRestriction
	const leftCte = definedAtFirstUse(
		cx,
		node.left,
		table,
		"left",
		"MATERIALIZED",
		() =>
			isNonEmpty(placed)
				? heldAt(cx, env, node.left, placed, place, [target(number)])
				: wholeRead(cx, env, node.left, [target(number)]),
		["number"]
	)
	const numberOf = (alias: string): Expr =>
		col(
			alias,
			defined(
				leftCte.columns[leftHeading.length],
				"the left side's CTE carries its number after its heading"
			)
		)
	const rightCte = definedAtFirstUse(
		cx,
		node.right,
		table,
		"right",
		"MATERIALIZED",
		() => wholeRead(cx, env, node.right, []),
		[]
	)
	const witness = namedAtFirstUse(
		cx,
		node,
		table,
		"witness",
		"MATERIALIZED",
		() => {
			const l =
				driver === "left"
					? sortedRead(cx, node.left, leftCte, patternColumnsOf(node.on, node.left.id))
					: heldRead(cx, node.left, leftCte)
			const r =
				driver === "right"
					? sortedRead(cx, node.right, rightCte, patternColumnsOf(node.on, node.right.id))
					: heldRead(cx, node.right, rightCte)
			const condition = conditionAt(cx, env, node, l.map, r.map, node.on, noPair)
			const [drives, read] = driver === "right" ? [r, l] : [l, r]
			const apart = cx.relationAlias(origin)
			const numbered = cx.supply.column(origin)
			const met = derived(
				fencedRead(
					driver === "right"
						? [targetAs(numberOf(l.alias), numbered)]
						: [target(lit.int(1, types.integer))],
					read.item,
					condition,
					[]
				),
				apart,
				true
			)
			return operandSelect(
				distinctCore(
					[targetAs(driver === "right" ? col(apart, numbered) : numberOf(l.alias), numbered)],
					[drives.item, met],
					[]
				)
			)
		},
		["number"]
	)
	const read = (): {
		readonly l: ReturnType<typeof heldRead>
		readonly met: (alias: string) => Expr
	} => {
		const l = heldRead(cx, node.left, leftCte)
		return {
			l,
			met: (alias) =>
				eq(
					col(alias, defined(witness.columns[0], "the witness CTE's one column")),
					numberOf(l.alias)
				)
		}
	}
	/** The left rows W holds, a join of their numbers to W's, each once, as W's numbers are DISTINCT. */
	const metRows = (mark: ReadonlyArray<Target>): SetCore => {
		const { l, met } = read()
		const alias = cx.relationAlias(origin)
		return cx.setOf(
			node,
			marked(node, l.map, mark),
			[l.item, definedRefAs(witness, alias)],
			[met(alias)]
		)
	}
	/** The left rows W lacks, NOT EXISTS of their numbers in it, which PostgreSQL reads as an anti join. */
	const unmetRows = (mark: ReadonlyArray<Target>): SetCore => {
		const { l, met } = read()
		return cx.setOf(
			node,
			marked(node, l.map, mark),
			[l.item],
			[
				notExists(cx.inSublink(), (inside) => {
					const alias = inside.relationAlias(origin)
					return simpleSelect(one, [definedRefAs(witness, alias)], [met(alias)])
				})
			]
		)
	}
	switch (node.kind) {
		case "SemiJoin":
			return withLeading(select(metRows([])), table.ctes)
		case "AntiJoin":
			return withLeading(select(unmetRows([])), table.ctes)
		case "MarkJoin":
			return withLeading(
				select(
					setOperation("UNION", [
						metRows([target(lit.bool(true))]),
						unmetRows([target(lit.bool(false))])
					])
				),
				table.ctes
			)
	}
}

/**
 * The targets of an existence test's rows read through `left` (patternMajor): its heading's columns, a mark join's mark
 * `mark`'s one target, which no other test's heading holds.
 */
const marked = (
	node: ExistenceTest,
	left: ColumnMap,
	mark: ReadonlyArray<Target>
): NonEmptyReadonlyArray<Target> =>
	node.kind === "MarkJoin"
		? mapNonEmpty(
				defined(
					isNonEmpty(node.heading) ? node.heading : undefined,
					"a mark join's heading holds its mark"
				),
				(c) =>
					c.name === node.mark
						? defined(mark[0], "a mark join's rows carry their mark")
						: target(columnIn(left, c.name))
			)
		: headingTargets(node.heading, left)

/**
 * The set an existence test delivers over its left side's rows `from`, read through `left`, its test `test` and the
 * conditions `kept` beside it: a semi- or anti-join keeps the rows its test holds of, the test in its WHERE; a mark join
 * keeps every row and delivers its test as the row's mark, an EXISTS among its targets, false where no right row meets
 * the row, never NULL, since every column its condition compares is NOT NULL.
 */
const testedSet = (
	cx: LowerContext,
	node: ExistenceTest,
	left: ColumnMap,
	from: ReadonlyArray<FromSource>,
	test: Expr,
	kept: ReadonlyArray<Expr>
): ReturnType<LowerContext["setOf"]> => {
	if (node.kind !== "MarkJoin") {
		return cx.setOf(node, headingTargets(node.heading, left), from, [test, ...kept])
	}
	const targets = node.heading.map((c) =>
		target(c.name === node.mark ? test : columnIn(left, c.name))
	)
	return cx.setOf(
		node,
		defined(isNonEmpty(targets) ? targets : undefined, "a mark join's heading holds its mark"),
		from,
		kept
	)
}

/**
 * An existence test whose right side is read at its left side's keys (cte-policy rightAtLeft `keys`, at `pairs`),
 * three reads of sets, none correlated with a row:
 *
 *   WITH l AS MATERIALIZED (<left>),
 *     r AS MATERIALIZED (SELECT … FROM <right> WHERE r.k = ANY (ARRAY(SELECT DISTINCT k FROM l)) …)
 *   SELECT DISTINCT l.* FROM l WHERE [NOT] EXISTS (SELECT 1 FROM r WHERE r.k = l.k AND <the rest of the condition>)
 *
 * the left side, its rows read in `env` at the restriction a reader placed on the test (context.ts restrictsInside, the
 * values the level that reads it fixes its columns at), held once (L, `heldAt`); the right side at the DISTINCT key
 * tuples L holds of its
 * join columns, each right column among L's values of the left column it is paired with, the pairs of one left row
 * together (context.ts ColumnValue `among`, the restriction's one AmongRows), lowered where `place` places it at them
 * (R'), each node under it the restriction reaches read there at them alone (the optimized lowering's restriction walk,
 * lower/shapes/semi-join atRowWalk, the nodes it reads twice held once inside R'; the conservative lowering's, where it
 * stands, R' the whole right side kept at them); and the test a flat EXISTS between the two under its whole condition
 * (existenceOf), the pairs among it. A level that reads the right columns of one relation holds their tuple's
 * membership in L's DISTINCT tuples (context.ts restrictedBy), `= ANY` of one column and a driving read of the tuples
 * for several (sql/bind.ts amongEntries), so an index on the columns is searched once per distinct tuple, never at the
 * cross product of each column's values: an index of two key columns read 90,000 rows at that product where its 300
 * distinct pairs read 300. Columns of two relations are two memberships, a superset of the pairs' rows, which the
 * condition's pairs then meet exactly.
 *
 * The left side's keys are read once for the statement, never once per left row: an EXISTS whose query held a WITH of
 * its own, correlated with the left row, was a subplan PostgreSQL ran once per left row, every CTE of its WITH derived
 * again for each (src/backend/executor/nodeSubplan.c ExecScanSubPlan rescans the subplan, its CTEs' initplans with it,
 * at each new parameter): a right side holding a node read twice derived it per left row, and a page of a serving
 * workload's 20,000 left rows derived it 20,000 times, a backend for minutes. Held as sets, the right side is derived
 * once at the keys and the test is an EXISTS over a CTE, which PostgreSQL pulls up into a semi- or anti-join of two CTE
 * scans (src/backend/optimizer/plan/subselect.c convert_EXISTS_sublink_to_join), a hash join of the two sets or a
 * nested loop over the fewer, its parameterizations those of two scans, never of the right side's relations: edullm's
 * anti-join on six key columns over a right side of 56 relations planned in 17 s where a bare EXISTS pulled the right
 * side itself up (KDL-runtime, grizzle 3821324d3). A CTE inside a recursion's term holds a left side that reads the
 * feedback as well, derived again at each iteration's working table.
 *
 * A right side that reads its left row, an anti-join's negation of the rule's variables (ir/rel.ts SemiJoin `right`), is
 * held at the DISTINCT tuples L holds of its join columns and of the left columns it reads (perKey), R' carrying each
 * tuple's values after its heading, and the test meets them at the left row's (`own`) beside its condition.
 */
const atLeftKeys = (
	cx: LowerContext,
	env: Env,
	node: ExistenceTest,
	pairs: NonEmptyReadonlyArray<ColumnPair>,
	place: AtLeft,
	table: CteTable<"left" | "right">
): Select => {
	const leftHeading = cx.narrowing.heading(node.left)
	const placed = env.restricted.get(node) ?? noRestriction
	const leftRows = isNonEmpty(placed)
		? heldAt(cx, env, node.left, placed, place, [])
		: wholeRead(cx, env, node.left, [])
	const leftCte = definedAtFirstUse(
		cx,
		node.left,
		table,
		"left",
		"MATERIALIZED",
		() => leftRows,
		[]
	)
	const keyColumn = (column: string): string =>
		defined(
			leftCte.columns[outputNames(leftHeading).indexOf(column)],
			"a column of the left side's CTE for each of its join columns"
		)
	const rows: AmongRows = { cte: leftCte.name }
	const restriction = mapNonEmpty(pairs, (p) => ({
		column: p.right,
		value: { kind: "among", rows, key: keyColumn(p.left) } as const
	}))
	const rightHeading = cx.narrowing.heading(node.right)
	const read = [...(cx.freeRefs(node.right).get(node.left.id) ?? [])]
	const keyed = dedupeNonEmpty(
		extendNonEmpty(
			mapNonEmpty(pairs, (p) => p.left),
			read
		)
	)
	const carried = isNonEmpty(read) ? keyed : []
	const rightCte = definedAtFirstUse(
		cx,
		node.right,
		table,
		"right",
		"MATERIALIZED",
		() =>
			isNonEmpty(read)
				? perKey(cx, env, node, pairs, place, { cte: leftCte.name, keyed, key: keyColumn })
				: heldAt(cx, env, node.right, restriction, place, []),
		carried
	)
	const l = heldRead(cx, node.left, leftCte)
	const witness: Witness = (inside, condition) => {
		const r = heldRead(inside, node.right, rightCte)
		const at = namedMap(
			r.alias,
			carried.map((name, i) => ({
				name,
				column: defined(
					rightCte.columns[rightHeading.length + i],
					"a column of the right side's CTE for each left column it is read at"
				)
			}))
		)
		const own = read.map((name) =>
			inside.equal(columnType(node.heading, name), columnIn(at, name), columnIn(l.map, name))
		)
		return simpleSelect(one, [r.item], [...condition(inside, r.map, noPair), ...own])
	}
	return withLeading(
		select(testedSet(cx, node, l.map, [l.item], existenceOf(cx, env, node, l.map, witness), [])),
		table.ctes
	)
}

/**
 * A side's targets, its heading's columns then `carried`: the heading's own where it holds a column, and where it holds
 * none, `carried` alone, or the one row of no column (headingTargets) where nothing is carried, so a CTE's columns are
 * its heading's then its carried ones (definedAtFirstUse), a left side of no column numbered by its one carried column.
 */
const withCarried = (
	heading: Heading,
	map: ColumnMap,
	carried: ReadonlyArray<Target>
): ReadonlyArray<Target> =>
	isNonEmpty(heading) || carried.length === 0
		? [...headingTargets(heading, map), ...carried]
		: carried

/**
 * An existence test read as a set test (cte-policy rightAtLeft `set`) where no reader restricts its rows (a restriction
 * a reader places on it bounds its left side, which existenceTest then probes per row as `row` reads it): its left
 * side's rows once, beside the tuples its right side holds of the columns its
 * condition pairs (keySetCore: DISTINCT where `keys` proves them no set), one UNION ALL of the two tagged 0 and 1, and
 * each left row's test whether a tuple of its pairs stands in its partition, a window over the union, in a level apart:
 *
 *   SELECT t.l1, … [, t.met] FROM (
 *     SELECT u.l1, …, u.tag, bool_or(u.tag = 1) OVER (PARTITION BY u.k1, …) AS met FROM (
 *       SELECT l.l1, …, l.p1, …, 0 FROM (<left>) AS l
 *       UNION ALL
 *       SELECT (SELECT f.l1 FROM (<left>) AS f LIMIT 1), …, k.k1, …, 1 FROM (SELECT DISTINCT r.k1, … FROM <right> AS r) AS k
 *     ) AS u(l1, …, k1, …, tag) OFFSET 0) AS t
 *   WHERE t.tag = 0 [AND [NOT] t.met]
 *
 * a mark join delivering `met` as each left row's mark. Its rows are the left side's, each once as it stands (tag 0),
 * each kept or marked by whether its pair columns' values are a tuple's: the window's partition of those values holds
 * a tag-1 row exactly where some right row meets it. A tuple's row carries the left side's columns too, as the union
 * requires: the values one left row holds, each read once for the statement (an uncorrelated scalar sub-link,
 * PostgreSQL's InitPlan), never NULL, so the statement states no NULL and no outer join (test/support/oracle/verify/
 * sql.ts); the filter keeps no tag-1 row, so no filler value reaches a row the test delivers, and where the left side
 * holds no row, its tuples' rows are kept by none either.
 *
 * Bounded in every statistics state by its shape alone: no join stands anywhere for the planner to nest, only an Append
 * of one read of each side, a Sort of their L + R rows by the pair columns and a WindowAgg, O((L + R) log(L + R)),
 * and the filler's sub-links, each run once. The level's OFFSET keeps PostgreSQL from pushing the filter on `tag`
 * below the window (allpaths.c subquery_is_pushdown_safe), which would empty every partition of its tuples, and a
 * conjunct of `tag` is no partition column, which the binding never pushes into a window's level (sql/bind.ts
 * pushedCore). Its condition's pairs are its whole condition: rightAtLeft reads a set test only where they are
 * (onlyPairsOf), its right side reading no row outside itself.
 */
const setTest = (
	cx: LowerContext,
	env: Env,
	node: ExistenceTest,
	pairs: NonEmptyReadonlyArray<ColumnPair>,
	keysOf: KeysOf
): Select => {
	const origin = { kind: "node", node: node.id } as const
	const leftHeading = cx.narrowing.heading(node.left)
	const keys = keysOf(cx, node.right)
	const left = cx.wrap(wholeRead(cx, env, node.left, []), leftHeading, origin)
	const right = cx.source(node.right, env)
	const tuplesAlias = cx.relationAlias(origin)
	const keyed = mapNonEmpty(pairs, (p) => ({ pair: p, column: cx.supply.column(origin) }))
	const tuples = derived(
		select(
			keySetCore(
				keys(keyed.map((k) => k.pair.right)),
				mapNonEmpty(keyed, (k) => targetAs(columnIn(right.map, k.pair.right), k.column)),
				[right.item],
				[]
			)
		),
		tuplesAlias,
		false
	)
	/** The value one row of the left side holds of `column`, read once for the statement: a tuple's row's filler. */
	const filler = (column: string): Expr =>
		subquery(cx.inSublink(), (inside) => {
			const held = inside.wrap(wholeRead(inside, env, node.left, []), leftHeading, origin)
			return {
				...simpleSelect([target(columnIn(held.map, column))], [held.item], []),
				limit: rowCount(lit.int(1, types.integer))
			}
		})
	const tag = (n: 0 | 1): Target => target(lit.int(n, types.integer))
	const [first, ...rest] = leftHeading.map((c) => target(columnIn(left.map, c.name)))
	const rows = keySetCore(
		keysOf(cx, node.left)(leftHeading.map((c) => c.name)),
		[
			defined(first, "a set test's left side holds the columns its condition pairs"),
			...rest,
			...keyed.map((k) => target(columnIn(left.map, k.pair.left))),
			tag(0)
		],
		[left.item],
		[]
	)
	const tupleRows = keyedSet(
		[
			...leftHeading.map((c) => target(filler(c.name))),
			...keyed.map((k) => target(col(tuplesAlias, k.column))),
			tag(1)
		],
		[tuples],
		[],
		"a set test's tuples"
	)
	const named = cx.freshColumns(outputNames(leftHeading), origin)
	const keyColumns = keyed.map(() => cx.supply.column(origin))
	const tagColumn = cx.supply.column(origin)
	const unionAlias = cx.relationAlias(origin)
	const tagged = derived(
		namedQuery(select(unionAll("disjoint", [rows, tupleRows])), [
			...named.map((n) => n.column),
			...keyColumns,
			tagColumn
		]),
		unionAlias,
		false
	)
	const metColumn = cx.supply.column(origin)
	const met: Expr = {
		kind: "call",
		fn: { kind: "builtin", name: "bool_or" },
		args: [eq(col(unionAlias, tagColumn), lit.int(1, types.integer))],
		star: false,
		distinct: false,
		orderBy: [],
		withinGroup: [],
		over: windowOf(
			keyColumns.map((k) => col(unionAlias, k)),
			[]
		)
	}
	const testedAlias = cx.relationAlias(origin)
	const windowed = derived(
		namedQuery(
			{
				...select(
					keyedSet(
						[
							...named.map((n) => target(col(unionAlias, n.column))),
							target(col(unionAlias, tagColumn)),
							target(met)
						],
						[tagged],
						[],
						"a set test's tagged rows"
					)
				),
				fence: "barrier"
			},
			[...named.map((n) => n.column), tagColumn, metColumn]
		),
		testedAlias,
		false
	)
	const tupleMet = col(testedAlias, metColumn)
	return select(
		testedSet(
			cx,
			node,
			namedMap(testedAlias, named),
			[windowed],
			node.kind === "AntiJoin" ? not(tupleMet) : tupleMet,
			[eq(col(testedAlias, tagColumn), lit.int(0, types.integer))]
		)
	)
}

/**
 * A side of an existence test held at its left side's keys (atLeftKeys) read at `restriction`: L at the restriction a
 * reader placed on the test, the values the level that reads it fixes its columns at (context.ts restrictsInside), and
 * R' at L's DISTINCT key tuples, each right column among L's values of its left column, so R' holds the level's values
 * too, through L's. Lowered where `place` places the restriction, each node under it the restriction reaches read there
 * at it (the optimized lowering's restriction walk, lower/shapes/semi-join atRowWalk; the conservative lowering's, where
 * it stands), and kept at the entries no node under it holds (AtLeft `held`), inside the side's CTE: a fence no
 * condition over the test's rows crosses, where L read whole read every unit's rows, its key bound by none (metis's
 * networks in force of an organization, the organization a correlation of the region that read them, BorrowRefused).
 */
const heldAt = (
	cx: LowerContext,
	env: Env,
	node: RelNode,
	restriction: NonEmptyReadonlyArray<ColumnEqualities[number]>,
	place: AtLeft,
	carried: ReadonlyArray<Target>
): OperandSelect => {
	const placed = place(cx, node, env, restriction)
	const rows = cx.source(node, placed.env)
	const heading = cx.narrowing.heading(node)
	const kept = equalitiesOver(
		cx,
		heading,
		rows.map,
		restriction.filter((e) => !placed.held.includes(e))
	)
	return withLeading(
		operandSelect(
			withAmong(
				keyedRead(withCarried(heading, rows.map, carried), [rows.item], kept.conditions),
				kept.among
			)
		),
		placed.ctes
	)
}

/**
 * A side of an existence test held whole where no reader restricts the test (atLeftKeys, patternMajor): its rows in
 * `env`, each with the targets `carried` after its heading.
 */
const wholeRead = (
	cx: LowerContext,
	env: Env,
	node: RelNode,
	carried: ReadonlyArray<Target>
): OperandSelect => {
	const rows = cx.source(node, env)
	return operandSelect(
		keyedRead(
			[...headingTargets(cx.narrowing.heading(node), rows.map), ...carried],
			[rows.item],
			[]
		)
	)
}

/** A CTE an existence test holds for `node` (atLeftKeys), read under a fresh alias, its columns by `node`'s heading. */
const heldRead = (
	cx: LowerContext,
	node: RelNode,
	cte: DefinedCte
): { readonly item: FromSource; readonly alias: string; readonly map: ColumnMap } => {
	const alias = cx.relationAlias({ kind: "node", node: node.id })
	const named = outputNames(cx.narrowing.heading(node)).map((name, at) => ({
		name,
		column: defined(cte.columns[at], "a column of a held CTE for each of its heading's")
	}))
	return { item: definedRefAs(cte, alias), alias, map: namedMap(alias, named) }
}

/**
 * A CTE an existence test holds for `node` read in the order of its columns `patterns` (patternMajor's driving side),
 * apart: `(SELECT * FROM cte ORDER BY <patterns> OFFSET 0)` under a fresh alias, its columns the CTE's by name, so the
 * LATERAL it drives meets the rows of one pattern together, each pattern compiled once however many rows of the list
 * hold it.
 */
const sortedRead = (
	cx: LowerContext,
	node: RelNode,
	cte: DefinedCte,
	patterns: ReadonlyArray<string>
): { readonly item: FromSource; readonly alias: string; readonly map: ColumnMap } => {
	const held = heldRead(cx, node, cte)
	const alias = cx.relationAlias({ kind: "node", node: node.id })
	const query: OperandSelect = {
		...simpleSelect(
			cte.columns.map((column) => targetAs(col(held.alias, column), column)),
			[held.item],
			[]
		),
		orderBy: patterns.map((name) => asc(columnIn(held.map, name))),
		fence: "barrier"
	}
	const named = outputNames(cx.narrowing.heading(node)).map((name, at) => ({
		name,
		column: defined(cte.columns[at], "a column of a held CTE for each of its heading's")
	}))
	return { item: derived(query, alias, false), alias, map: namedMap(alias, named) }
}

/**
 * The left side's DISTINCT tuples of the columns an existence test reads its right side at (atLeftKeys): the name of
 * the left side's CTE, the left columns in the order the right side's CTE carries them after its heading, and the
 * CTE's column of each.
 */
interface LeftKeys {
	readonly cte: string
	readonly keyed: NonEmptyReadonlyArray<string>
	readonly key: (column: string) => string
}

/**
 * The right side of an anti-join that reads its left row (ir/rel.ts SemiJoin `right`, a negation reading the rule's
 * variables), held at the left side's keys (atLeftKeys): read once at each DISTINCT tuple `keys` holds of the left
 * columns it is read at, its join columns and the columns it reads of the left row itself, its rows at the tuple beside
 * the tuple's values,
 *
 *   SELECT r.*, k.* FROM (SELECT DISTINCT h.k, h.p FROM l AS h) AS k,
 *     LATERAL (SELECT … FROM <right at k> AS r WHERE r.k = k.k OFFSET 0) AS r
 *
 * the right side lowered at the tuple as a probe lowers it at the left row (existenceTest), its join columns at the
 * tuple's values, pushed into the nodes under it where `place` places them, and each column it reads of the left row
 * read of the tuple, read apart by the one printer of a step (lower/conservative/step fencedRead). The test then meets
 * the right side's CTE at the left row's values of the columns it read (atLeftKeys `own`) and under its condition. Its
 * rows at a left row are those at the tuple of the row's values, a function of the values alone: a relation is a set,
 * its rows DISTINCT, so two rows of equal values are one. Each WITH the right side holds at the tuple stands inside the
 * LATERAL subquery of the right side's CTE, derived once for each tuple, never once for each left row and never inside
 * the test's sub-link, which reads two CTEs alone.
 */
const perKey = (
	cx: LowerContext,
	env: Env,
	node: ExistenceTest,
	pairs: NonEmptyReadonlyArray<ColumnPair>,
	place: AtLeft,
	keys: LeftKeys
): OperandSelect => {
	const origin = { kind: "node", node: node.id } as const
	const named = mapNonEmpty(keys.keyed, (name) => ({ name, column: cx.supply.column(origin) }))
	const leftAlias = cx.relationAlias(origin)
	const keysAlias = cx.relationAlias(origin)
	const tuples = derived(
		select(
			distinctCore(
				mapNonEmpty(named, (n) => targetAs(col(leftAlias, keys.key(n.name)), n.column)),
				[cteRefAs(keys.cte, leftAlias)],
				[]
			)
		),
		keysAlias,
		false
	)
	const at = namedMap(keysAlias, named)
	const restriction: ColumnEqualities = pairs.map((p) => ({
		column: p.right,
		value: equalTo(columnIn(at, p.left))
	}))
	const placed = place(cx, node.right, extendEnv(env, [[node.left.id, at]]), restriction)
	const right = cx.source(node.right, placed.env)
	const heading = cx.narrowing.heading(node.right)
	const kept = equalitiesOver(
		cx,
		heading,
		right.map,
		restriction.filter((e) => !placed.held.includes(e))
	)
	const read = cx.wrapAs(
		withLeading(
			headingRead(heading, right.map, right.item, kept.conditions, kept.among),
			placed.ctes
		),
		heading,
		origin,
		true
	)
	return operandSelect(
		keyedRead(
			[...headingTargets(heading, read.map), ...named.map((n) => target(columnIn(at, n.name)))],
			[tuples, read.item],
			[]
		)
	)
}

/**
 * The conjuncts `parts` of a semi- or anti-join's condition as conditions of its test, lowered by `cx` in `env`, the
 * scope its left side is read in, its left side's columns read through `left` and its right side's through `right`:
 * each pair of columns it equates (logical/join-condition.ts pairOf) compared as every equality a lowering emits is
 * (LowerContext equal), but one the right side holds itself (`held`), each other conjunct lowered as the expression it
 * is, over both sides.
 */
const conditionAt = (
	cx: LowerContext,
	env: Env,
	node: ExistenceTest,
	left: ColumnMap,
	right: ColumnMap,
	parts: ReadonlyArray<ScalarExpr>,
	held: HeldPair
): ReadonlyArray<Expr> => {
	const scope = extendEnv(env, [
		[node.left.id, left],
		[node.right.id, right]
	])
	return parts.flatMap((e) => {
		const p = pairOf(e, node.left.id, node.right.id)
		return p === undefined
			? [lowerExpr(cx, e, scope)]
			: held(p)
				? []
				: [
						cx.equal(
							columnType(node.heading, p.left),
							columnIn(right, p.right),
							columnIn(left, p.left)
						)
					]
	})
}

/**
 * Whether the right side holds a pair of the condition at the left row itself (semi-join/exists.ts AtLeft `held`):
 * its rows are those at the left row's value of the pair's left column, so the condition states the pair no more.
 */
type HeldPair = (pair: ColumnPair) => boolean

/** No pair held: a right side read where it stands, or as a set the condition joins to the left side's. */
export const noPair: HeldPair = () => false

/**
 * A conjunct of a semi-join's condition that is a disjunction of conditions reading its right side (`reading`) and
 * conditions reading none of it (`apart`), A(w) ∨ B, and its place in the condition (`at`).
 */
interface Split {
	readonly at: number
	readonly reading: NonEmptyReadonlyArray<ScalarExpr>
	readonly apart: NonEmptyReadonlyArray<ScalarExpr>
}

/**
 * The first conjunct of a semi-join's condition that is a disjunction of a condition reading its right side and one
 * reading none of it (Split), by its disjuncts (logical/props.ts disjuncts); undefined where no conjunct is. The
 * existence rule makes one where an occurrence's own variable and the rest of its region are read by such a condition
 * (lower/optimize/existence ownConditions `joining`), `v14.tick0 >= p0_0 or v4.tick0 = p0_1` over two Dpow occurrences.
 */
const splitOf = (node: NodeOf<"SemiJoin">): Split | undefined => {
	for (const [at, part] of node.on.entries()) {
		const all = disjuncts(part)
		const reading = all.filter((d) => d.deps.nodes.includes(node.right.id))
		const apart = all.filter((d) => !d.deps.nodes.includes(node.right.id))
		if (isNonEmpty(reading) && isNonEmpty(apart)) {
			return { at, reading, apart }
		}
	}
	return undefined
}

/**
 * The query of a semi- or anti-join's right side inside its EXISTS, lowered by `inside`, the scope inside it
 * (SublinkContext), under the conditions `condition` gives over the right side's columns `right`, but the pairs the
 * right side holds itself (`held`).
 */
export type Witness = (
	inside: SublinkContext,
	condition: (inside: SublinkContext, right: ColumnMap, held: HeldPair) => ReadonlyArray<Expr>
) => OperandSelect

/**
 * A semi- or anti-join's test, a condition of its left side read in `env` through `left`: NOT EXISTS of an anti-join's
 * right side under its condition (conditionAt), and EXISTS of a semi-join's, the witness query `witness` builds. A
 * semi-join whose condition holds a disjunction of a condition reading its right side and one reading none of it
 * (splitOf) is two EXISTS, the first under its condition with the disjunction's reading side in its place, the second
 * under the rest of it beside the side apart, read in the left side's scope:
 *
 *   ∃w (P(w) ∧ (A(w) ∨ B))  =  ∃w (P(w) ∧ A(w))  ∨  (B ∧ ∃w P(w))
 *
 * One EXISTS over the disjunction reads the right side in full, every row of it, for each left row B leaves unmet:
 * without a pair to seek by, PostgreSQL plans it as a nested loop semi-join whose join filter is the disjunction, the
 * product the existence test was to end (serving.test.ts's generated workloads hung on one at rotating seed 0xcab56f27,
 * `v14.tick0 >= p0_0 or v4.tick0 = p0_1` over two Dpow occurrences, a backend for minutes: 4 * 10^8 rows of join filter
 * at 20,000 a side, 26 s). As two, neither reads a pair of a right row and a left row for the disjunction: the second
 * reads nothing of the left but its pairs, and PostgreSQL evaluates an EXISTS reading nothing of its outer query once,
 * an InitPlan, and one correlated by pairs alone as a hashed subplan (convert_EXISTS_to_ANY), 1.7 ms and 4.7 ms over
 * the same rows. The semi-join stays one in the IR, so its region is one rule's, which a search ranks and a take reads
 * (lower/optimize/existence semiJoinOn). Only the first such disjunction splits, any later one read whole by both: the
 * test is at most two EXISTS whatever its condition, each reading every conjunct once, where splitting each of k would
 * be 2^k. A NULL B leaves the test NULL where the EXISTS of the whole is false, and the test stands in a WHERE, where
 * both filter the row out.
 */
export const existenceOf = (
	cx: LowerContext,
	env: Env,
	node: ExistenceTest,
	left: ColumnMap,
	witness: Witness
): Expr => {
	const over =
		(parts: ReadonlyArray<ScalarExpr>) =>
		(inside: SublinkContext): OperandSelect =>
			witness(inside, (within, right, held) =>
				conditionAt(within, env, node, left, right, parts, held)
			)
	if (node.kind === "AntiJoin") {
		return notExists(cx.inSublink(), over(node.on))
	}
	if (node.kind === "MarkJoin") {
		return exists(cx.inSublink(), over(node.on))
	}
	const split = splitOf(node)
	if (split === undefined) {
		return exists(cx.inSublink(), over(node.on))
	}
	const outside = extendEnv(env, [[node.left.id, left]])
	const reading = exists(cx.inSublink(), (inside) =>
		witness(inside, (within, right, held) => {
			const scope = extendEnv(env, [
				[node.left.id, left],
				[node.right.id, right]
			])
			return node.on.flatMap((e, at) =>
				at === split.at
					? [or(mapNonEmpty(split.reading, (d) => lowerExpr(within, d, scope)))]
					: conditionAt(within, env, node, left, right, [e], held)
			)
		})
	)
	const rest = exists(cx.inSublink(), over(node.on.filter((_, at) => at !== split.at)))
	return or([reading, and([or(mapNonEmpty(split.apart, (d) => lowerExpr(cx, d, outside))), rest])])
}

/**
 * Where an existence test lowers its right side at its left side's values (cte-policy rightAtLeft): `env` with the
 * right side `node` at `restriction`, each join column at the left row's value or among the left side's DISTINCT values
 * of it; the CTEs the query that reads it holds for the nodes under it read twice at them, defined at their first read
 * (context.ts restrictedRead), none where it is read per left row (rightAtLeft `row`, a right side that holds no set
 * there); and the entries the node or a node under it holds itself (`held`, context.ts heldUnder), which the query
 * then states no more, neither as a restriction of the right side nor as a pair of the test's condition.
 */
export type AtLeft = (
	cx: LowerContext,
	node: RelNode,
	env: Env,
	restriction: ColumnEqualities
) => { readonly env: Env; readonly ctes: Iterable<Cte>; readonly held: ColumnEqualities }

/**
 * A right side lowered where it stands: a lowering that derives no set once reads each node where it is read, the
 * whole right side kept at the left side's values.
 */
/**
 * What the rows a lowering reads of a node prove of their keys (conservative/keys.ts RowKeys), which a set test's
 * tuples are DISTINCT by only where they prove nothing: the optimized lowering's physical facts (lower/shapes
 * rowKeysOf), none in the conservative lowering, which proves nothing (`unprovedKeys`).
 */
export type KeysOf = (cx: LowerContext, node: RelNode) => RowKeys

/** The conservative lowering's keys: none proved, so each key set deduplicates (conservative/keys.ts noRowKeys). */
export const unprovedKeys: KeysOf = () => noRowKeys

export const asItStands: AtLeft = (_cx, _node, env) => ({ env, ctes: [], held: noRestriction })

/**
 * Whether a lowering's existence tests meet every row of their left sides: a law's full violation query, the
 * migration's probe of every stored fact (deploy/snapshot/violation.ts), whose tests a hash join of both sides reads
 * once, where the left side's keys, every stored row's, would restrict the right side to nothing it does not read
 * whole, held once more for it. Every other lowering reads a unit's rows: a query's or a write's by their parameters, a
 * rule's probe by its delta, a read-back by its write's, a membership at one row.
 */
const readsWhole = (subject: ConservativeOptions["subject"]): boolean => {
	switch (subject.kind) {
		case "violationProbe":
			return true
		case "query":
		case "write":
		case "ruleRegion":
		case "readBack":
		case "membership":
			return false
	}
}
