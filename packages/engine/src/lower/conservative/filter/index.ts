import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { HeadingColumn, NodeOf, Occurrence, RelNode } from "#compiler/ir/rel.ts"
import { patternColumnsOf } from "#compiler/logical/join-condition.ts"
import { conjuncts } from "#compiler/logical/props.ts"
import {
	type ColumnEqualities,
	columnIn,
	type CteTable,
	type Env,
	equalTo,
	extendEnv,
	headingTargets,
	keptEnv,
	type LowerContext,
	type Lowerers,
	namedAtFirstUse,
	namedMap,
	type NodeLowerer,
	restrictedEnv,
	wholeSelect,
	withLeading
} from "#compiler/lower/conservative/context.ts"
import { lowerExpr } from "#compiler/lower/conservative/expr/index.ts"
import type { Expr, OperandSelect } from "#compiler/sql/ast.ts"
import {
	arrayOf,
	arrays,
	asc,
	col,
	columnDefinition,
	definedRefAs,
	core,
	derived,
	groupArray,
	grouped,
	keyedRead,
	operandSelect,
	provedCore,
	rowsArray,
	select,
	target
} from "#compiler/sql/build.ts"
import { namedQuery } from "#compiler/sql/naming.ts"

/**
 * Filter: keep the tuples for which the predicate is true.
 *
 *   SELECT r2.c1, r2.c2 FROM (<input>) AS r2(c1, c2) WHERE <predicate>
 *
 * The predicate reads its input's columns only (valid DAG), and outer values through the environment. Its non-null
 * proof is the IR's, so the plain WHERE keeps exactly the true bindings. The heading is the input's, so the rows kept of
 * a set are a set (wholeSelect), and of rows that may repeat, the node's set boundary makes them one. The input is read
 * for this read alone, its rows kept at the predicate's conjuncts (context.ts Kept).
 *
 * A predicate that matches a column of its input as a pattern, a relation parameter's Text.patternColumn the input
 * carries (logical/join-condition.ts patternColumnsOf), reads its input in the order of those columns, apart:
 *
 *   SELECT r3.c1, r3.c2 FROM (SELECT ... FROM (<input>) AS r2 ORDER BY r2.<pattern> OFFSET 0) AS r3 WHERE <predicate>
 *
 * PostgreSQL keeps 32 compiled regexes a backend (src/backend/utils/adt/regexp.c MAX_CACHED_RES, an LRU): rows tested
 * in the order they come compile each pattern again at every row once a list holds more than 32, where rows in the
 * order of their patterns test each pattern's rows together, each pattern compiled once. The input keeps its rows at the
 * predicate's other conjuncts alone, never at a match of a pattern column, which would test the rows before the sort; the
 * OFFSET keeps the predicate above the sort (src/backend/optimizer/path/allpaths.c subquery_is_pushdown_safe refuses a qual into a subquery with
 * an OFFSET), so it is evaluated on the sorted rows as they come. A filter in its held form (heldSides), evaluated once
 * where it stands, reads its list apart from what it holds instead (heldRead).
 */
const lowerFilter: NodeLowerer<"Filter"> = (node, cx, env) => {
	const patterns = patternColumnsOf([node.pred], node.input.id)
	const sides = isNonEmpty(patterns) ? heldSides(cx, node, patterns, env) : undefined
	const holding = cx.openCtes<"held">()
	if (sides !== undefined && holding.kind === "query") {
		return heldRead(node, cx, env, sides, holding.table)
	}
	const kept = conjuncts(node.pred).filter((c) => patternColumnsOf([c], node.input.id).length === 0)
	const input = cx.source(node.input, keptEnv(env, node.input, kept))
	const heading = cx.narrowing.heading(node.input)
	const read = isNonEmpty(patterns)
		? cx.wrap(
				{
					...operandSelect(keyedRead(headingTargets(heading, input.map), [input.item], [])),
					orderBy: mapNonEmpty(patterns, (name) => asc(columnIn(input.map, name))),
					fence: "barrier"
				},
				heading,
				{ kind: "node", node: node.id }
			)
		: input
	const scope = extendEnv(env, [[node.input.id, read.map]])
	return wholeSelect(cx, node, [read.item], headingTargets(node.heading, read.map), [
		lowerExpr(cx, node.pred, scope)
	])
}

/**
 * A pattern filter's two sides in its held form, as lower/optimize/pattern reads a match apart (readApart): a region of
 * exactly two occurrences and no equality or correlation, the list's, binding every pattern column the predicate
 * matches and no constant, and the held side's, over one source, sharing `shared` (at least one variable) with the
 * list, each a column of each, its constants read with its range; the filter read by no restriction of its reader's
 * (where one is read per row, it is read at that row in the plain form).
 */
interface HeldSides {
	readonly list: Occurrence
	readonly held: Occurrence
	/** The list's columns its patterns stand in, which it is sorted by. */
	readonly patterns: NonEmptyReadonlyArray<string>
	/** Each shared variable's column of the list and of the held source. */
	readonly shared: NonEmptyReadonlyArray<{ readonly list: FieldName; readonly held: FieldName }>
	/** The held source's columns, each carried as an array. */
	readonly columns: NonEmptyReadonlyArray<HeadingColumn>
}

const heldSides = (
	cx: LowerContext,
	node: NodeOf<"Filter">,
	patterns: NonEmptyReadonlyArray<string>,
	env: Env
): HeldSides | undefined => {
	const region = node.input
	if (
		region.kind !== "MatchRegion" ||
		region.equalities.length > 0 ||
		region.correlated.length > 0 ||
		env.restricted.has(node) ||
		env.restricted.has(region)
	) {
		return undefined
	}
	const [first, second, ...more] = region.occurrences
	if (first === undefined || second === undefined || more.length > 0) {
		return undefined
	}
	const binds = (o: Occurrence, name: string): FieldName | undefined =>
		o.bindings.find((b) => b.var.name === name)?.column
	const [list, held] = patterns.every((p) => binds(first, p) !== undefined)
		? [first, second]
		: [second, first]
	const listColumns = patterns.flatMap((p) => {
		const c = binds(list, p)
		return c === undefined ? [] : [c]
	})
	const shared = list.bindings.flatMap((b) => {
		const h = binds(held, b.var.name)
		return h === undefined ? [] : [{ list: b.column, held: h }]
	})
	const columns = cx.narrowing.heading(held.source)
	return isNonEmpty(listColumns) &&
		listColumns.length === patterns.length &&
		isNonEmpty(shared) &&
		isNonEmpty(columns) &&
		list.constants.length === 0
		? { list, held, patterns: listColumns, shared, columns }
		: undefined
}

/**
 * A pattern filter in its held form (heldSides), evaluated once where it stands: its list grouped at the values of the
 * columns it shares with the held side, each group carrying its list rows as arrays in the order of their patterns, and
 * the held side derived once at each group's values, its rows carried beside them as arrays too:
 *
 *   WITH h AS MATERIALIZED (
 *     SELECT g.s1, ..., g.l1, ..., a.x1, ... FROM (SELECT l.s1, ..., array_agg(l.c1 ORDER BY l.<pattern>), ...
 *       FROM <list> AS l GROUP BY l.s1, ...) AS g,
 *       LATERAL (SELECT array_agg(x.x1), ... FROM (<held at g.s1, ...>) AS x) AS a)
 *   SELECT ... FROM h, LATERAL (SELECT u.* FROM unnest(h.l1, ...) AS u) AS r, LATERAL (SELECT u.* FROM
 *     unnest(h.x1, ...) AS u OFFSET 0) AS m
 *   WHERE <predicate>
 *
 * The held side is read once for each distinct shared value of the list, its source's range at that value (an index
 * descent where its key leads with the shared columns), and held as one row a value whose columns are arrays aligned row
 * by row (the carrier form, share/keyed.ts), beside that value's own list rows: each row of h is read once, its list rows
 * and its held rows unnested from it, never looked up at a list row's values, so h is scanned once whatever the list
 * holds, where a lookup of h at each list row's values read h again for each list row, a filter dropping every other
 * value's row (qti-pie's Timeback metaDrive, an OR of two paths' clause rows). Each list row tests its own value's held
 * rows together, one pattern compiled once for them, and a value's list rows come in the order of their patterns; the
 * OFFSET keeps the predicate at the loop, over the rows as they come. Its work: the distinct values' ranges read once, h
 * read once, and each list row's own held rows tested, never a sort of the joined rows and never a range read again for
 * a second row at its value. qti-pie's Timeback metadata filter of 80 clauses at two paths read MetadataString's range at
 * each clause, 900,391 strings, and sorted the 900,391 pairs; held, it reads the two paths' 23,000 strings once.
 */
const heldRead = (
	node: NodeOf<"Filter">,
	cx: LowerContext,
	env: Env,
	sides: HeldSides,
	table: CteTable<"held">
): OperandSelect => {
	const origin = { kind: "node", node: node.id } as const
	const { list, held, shared, columns: heldHeading } = sides
	const listHeading = cx.narrowing.heading(list.source)
	const listColumns = mapNonEmpty(
		defined(
			isNonEmpty(listHeading) ? listHeading : undefined,
			"a pattern list's heading, which binds its patterns"
		),
		(c) => c
	)
	const heldCte = namedAtFirstUse(
		cx,
		node,
		table,
		"held",
		"MATERIALIZED",
		() => {
			const rows = cx.source(list.source, env)
			const groupAlias = cx.relationAlias(origin)
			const values = cx.supply.columns(shared.map(() => origin))
			const listArrays = cx.supply.columns(listColumns.map(() => origin))
			const byPattern = {
				kind: "ordered",
				by: mapNonEmpty(sides.patterns, (c) => asc(columnIn(rows.map, c)))
			} as const
			const groups = derived(
				namedQuery(
					select(
						grouped(
							core(
								[
									...shared.map((s) => target(columnIn(rows.map, s.list))),
									...listColumns.map((c) =>
										target(groupArray(columnIn(rows.map, c.name), byPattern))
									)
								],
								[rows.item],
								[]
							),
							shared.map((s) => columnIn(rows.map, s.list))
						)
					),
					[...values, ...listArrays]
				),
				groupAlias,
				false
			)
			const at = restrictedEnv(
				env,
				new Map<RelNode, ColumnEqualities>([
					[
						held.source,
						[
							...shared.map((s, i) => ({
								column: s.held,
								value: equalTo(col(groupAlias, defined(values[i], "a shared value's column")))
							})),
							...held.constants.map((k) => ({
								column: k.column,
								value: equalTo(lowerExpr(cx, k.expr, env))
							}))
						]
					]
				])
			)
			const heldRows = cx.wrap(cx.lower(held.source, at), heldHeading, origin)
			const aggregatesAlias = cx.relationAlias(origin)
			const aggregates = cx.supply.columns(heldHeading.map(() => origin))
			const carried = derived(
				namedQuery(
					select(
						provedCore(
							"oneRow",
							heldHeading.map((c) =>
								target(
									rowsArray(columnIn(heldRows.map, c.name), arrayType(cx, c), { kind: "unordered" })
								)
							),
							[heldRows.item],
							[]
						)
					),
					aggregates
				),
				aggregatesAlias,
				true
			)
			return operandSelect(
				keyedRead(
					[
						...values.map((c) => target(col(groupAlias, c))),
						...listArrays.map((c) => target(col(groupAlias, c))),
						...aggregates.map((c) => target(col(aggregatesAlias, c)))
					],
					[groups, carried],
					[]
				)
			)
		},
		[
			...shared.map((s) => s.held),
			...listColumns.map((c) => `list_${c.name}`),
			...heldHeading.map((c) => `held_${c.name}`)
		]
	)
	const heldAlias = cx.relationAlias(origin)
	const cteColumn = (i: number): Expr =>
		col(heldAlias, defined(heldCte.columns[i], "the held CTE's column"))
	/** The rows of `columns` one row of h carries from its arrays at `first`, read in lockstep as a set of their own. */
	const unnested = (
		columns: NonEmptyReadonlyArray<HeadingColumn>,
		first: number,
		fenced: boolean
	) => {
		const unnestAlias = cx.relationAlias(origin)
		const carried = mapNonEmpty(columns, (c, j) => ({
			definition: columnDefinition(cx.supply.column(origin), cx.baseTypeRef(c.type)),
			array: cteColumn(first + j)
		}))
		const alias = cx.relationAlias(origin)
		const names = cx.supply.columns(columns.map(() => origin))
		const read = operandSelect(
			keyedRead(
				carried.map((u) => target(col(unnestAlias, u.definition.name))),
				[arrays({ kind: "carried", columns: carried }, unnestAlias)],
				[]
			)
		)
		return {
			item: derived(namedQuery(fenced ? { ...read, fence: "barrier" } : read, names), alias, true),
			map: namedMap(
				alias,
				columns.map((c, j) => ({ name: c.name, column: defined(names[j], "an unnested column") }))
			)
		}
	}
	const listRows = unnested(listColumns, shared.length, false)
	const matched = unnested(heldHeading, shared.length + listColumns.length, true)
	const regionMap = new Map(
		node.input.heading.flatMap((c): ReadonlyArray<readonly [string, Expr]> => {
			const fromList = list.bindings.find((b) => b.var.name === c.name)
			const fromHeld = held.bindings.find((b) => b.var.name === c.name)
			return fromList !== undefined
				? [[c.name, columnIn(listRows.map, fromList.column)]]
				: fromHeld !== undefined
					? [[c.name, columnIn(matched.map, fromHeld.column)]]
					: []
		})
	)
	const scope = extendEnv(env, [[node.input.id, regionMap]])
	return withLeading(
		wholeSelect(
			cx,
			node,
			[definedRefAs(heldCte, heldAlias), listRows.item, matched.item],
			headingTargets(node.heading, regionMap),
			[lowerExpr(cx, node.pred, scope)]
		),
		table.ctes
	)
}

/** The array type of a held column's values (sql/build.ts arrayOf): every base type has one. */
const arrayType = (cx: LowerContext, c: HeadingColumn) =>
	defined(arrayOf(cx.baseTypeRef(c.type)), "a base type's array: a set's is its roster's domain's")

/** This kind's entry of the conservative kind table (dispatch.ts). */
export const filterLowering: Lowerers<"Filter"> = { Filter: lowerFilter }
