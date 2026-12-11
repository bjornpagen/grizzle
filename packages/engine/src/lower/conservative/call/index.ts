import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { NodeId } from "#compiler/core/ids.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import {
	fieldColumnType,
	rowTypeOf,
	variantAttributes,
	variantTagAttribute
} from "#compiler/ir/physical.ts"
import {
	type CallValueOver,
	decodedPathHeading,
	type Heading,
	type NodeOf,
	piecesHeading,
	resolvedWithinHeading,
	restHeading,
	seriesHeading,
	type SplitCallOver,
	splitLastHeading,
	srcsetHeading,
	srcsetTrailHeading,
	tokensHeading
} from "#compiler/ir/rel.ts"

import type { ScalarExpr } from "#compiler/ir/expr.ts"
import { baseOf, type ScalarType } from "#compiler/ir/scalar.ts"
import {
	columnIn,
	type ColumnMap,
	emptyEnv,
	type Env,
	envOf,
	type EvaluationLookup,
	factSetCore,
	type LowerContext,
	type Lowerers,
	type NodeLowerer
} from "#compiler/lower/conservative/context.ts"
import type { ParentRows } from "#compiler/lower/conservative/deliver.ts"
import { lowerExpr } from "#compiler/lower/conservative/expr/index.ts"
import { collapsedText } from "#compiler/lower/conservative/expr/ops.ts"
import { provedEmpty } from "#compiler/lower/optimize/cte-policy/index.ts"
import { srcsetCandidateRegex } from "#compiler/scalar/regex/srcset.ts"
import type {
	Call,
	Cte,
	Expr,
	FromSource,
	OperandSelect,
	Select,
	SourceRows
} from "#compiler/sql/ast.ts"
import {
	arrayInside,
	arrayOf,
	binary,
	call,
	cast,
	col,
	composite,
	definedCte,
	type DefinedCte,
	definedRefAs,
	eq,
	keyedSet,
	lateralDerived,
	lit,
	or,
	qualifiedCall,
	select,
	target,
	types
} from "#compiler/sql/build.ts"
import { namedQuery } from "#compiler/sql/naming.ts"

/** A Call's function of the kind `K` (ir/rel.ts CallFunctionOver), with its arguments. */
type CalledOf<K extends NodeOf<"Call">["function"]["kind"]> = Extract<
	NodeOf<"Call">["function"],
	{ readonly kind: K }
>

/** The node a call's names are minted for, and the label refusals name it by. */
const originOf = (node: NodeOf<"Call">) => ({ kind: "node", node: node.id }) as const

/**
 * A declared function's call at its arguments, as its FROM item, `<level>.<function>(<args>) AS <alias>(<columns>)`,
 * `count` fresh columns renaming its result's columns positionally, a row's attributes or a set's columns in its row
 * type's order; `itemRows` what its rows are, a set where it returns one row, a row's, and rows that may repeat where
 * it returns a set's, which nothing proves it returns each once.
 *
 * Each argument is passed in the function's parameters' order, its arguments' names' code point order: a value cast to
 * its declared type's base, the type the function takes it at; rows as the array of the heading's row type
 * (ir/physical.ts rowTypeOf), each element the row of the argument query's fields in the heading's order, its row
 * type's attributes',
 * `ARRAY(SELECT ROW(r2.c1, r2.c2)::<level>.__rows_<digest> FROM (<rows argument>) AS r2(c1, c2))`, and a rows argument
 * proved empty (lower/optimize/cte-policy provedEmpty) the empty array of the row type,
 * `'{}'::<level>.__rows_<digest>[]`, a value that derives nothing. An argument reads outer values through the
 * environment, a region's columns among them, so a call that reads its region's variables is placed LATERAL by the
 * region (match-region), and runs once per binding of the matches before it.
 */
const calledItem = (
	node: NodeOf<"Call">,
	called: CalledOf<"declared" | "field">,
	count: number,
	itemRows: SourceRows,
	cx: LowerContext,
	env: Env
): { readonly item: FromSource; readonly columns: ReadonlyArray<Expr> } => {
	const fn = cx.names.declaredFunction(called.name)
	const args = called.args.map((a): Expr => {
		if (a.kind === "value") {
			return cast(lowerExpr(cx, a.expr, env), cx.baseTypeRef(a.type))
		}
		const row = rowTypeOf(
			cx.names,
			fn.types,
			mapNonEmpty(a.columns, (c) => ({ name: c.name, type: { kind: "value", type: c.type } }))
		)
		if (provedEmpty(a.rows)) {
			return lit.text("{}", defined(arrayOf(row.type), "the array of a row type"))
		}
		/** The argument's query, lowered inside its ARRAY subquery, a sublink of the call's FROM item. */
		const argument = arrayInside(cx.inSublink(), (inside) => {
			const rows = inside.source(a.rows, env)
			const element = composite(
				mapNonEmpty(a.columns, (c) => columnIn(rows.map, c.name)),
				row.type
			)
			return select(keyedSet([target(element)], [rows.item], [], "a call's rows argument"))
		})
		return argument
	})
	const alias = cx.relationAlias(originOf(node))
	const columns = Array.from({ length: count }, () => cx.supply.column(originOf(node)))
	return {
		item: {
			kind: "function",
			call: qualifiedCall(fn.ref, args),
			alias,
			columns: { kind: "named", names: columns, ordinality: false },
			lateral: false,
			rows: itemRows
		},
		columns: columns.map((c) => col(alias, c))
	}
}

/**
 * The refusal of a NULL a function returned where grizzle holds a value: `pg_catalog.num_nonnulls(<values>) = n OR
 * <level>.__refuse('22004', '<function>', '<what held it>')`, through the installation's refusal function (SQLSTATE
 * 22004, null_value_not_allowed), since grizzle holds no NULL, so no row of a function's result is absent at a field.
 */
const refusingNull = (
	cx: LowerContext,
	name: string,
	values: NonEmptyReadonlyArray<Expr>,
	held: string
): Expr =>
	or([
		binary("=", call("num_nonnulls", values), lit.int(values.length, types.integer)),
		qualifiedCall(cx.names.refusal, [
			lit.text(sqlstates.nullValueNotAllowed, types.text),
			lit.text(name, types.text),
			lit.text(`function ${name} returned ${held}`, types.text)
		])
	])

/**
 * A call's rows, a set, each value of its declared type: the columns `columns` of the sources `from` where `where`
 * holds, each cast to the type its field's values are stored as (ir/physical.ts fieldColumnType): a domain's, a
 * pattern's or a closed id's roster's domain, which PostgreSQL checks the value at, raising where it is none of the
 * type, a code no handle of the roster holds among them, so the call's value is the field's typed; a set of facts by
 * their identity (context.ts factSetCore).
 */
const calledRows = (
	node: NodeOf<"Call">,
	columns: ReadonlyArray<Expr>,
	from: ReadonlyArray<FromSource>,
	where: ReadonlyArray<Expr>,
	cx: LowerContext
): OperandSelect => {
	const heading = node.heading
	if (!isNonEmpty(heading)) {
		defect("a call's heading, its result's fields, of at least one field")
	}
	return select(
		factSetCore(
			heading.map((c, i) => ({
				target: target(
					cast(
						defined(columns[i], "a column of the call per field of its heading"),
						fieldColumnType(cx.names, c.type).type
					)
				),
				type: c.type
			})),
			from,
			where
		)
	)
}

/**
 * A declared function's call that returns rows: the rows it returns for its arguments, a set, each value of its
 * declared type (calledRows).
 *
 *   SELECT DISTINCT r3.c3::<its type>, r3.c4::<its type>
 *     FROM <level>.<function>(<value>::<base type>, ARRAY(...), ...) AS r3(c3, c4)
 *     WHERE pg_catalog.num_nonnulls(r3.c3, r3.c4) = 2 OR <level>.__refuse('22004', '<function>', ...)
 *
 * The function's rows are its row type's (calledItem), its columns renamed positionally, in its attributes' order, its
 * heading's fields' names' code point order, each to a fresh column of the statement; a row that holds NULL at any column is refused
 * (refusingNull).
 */
const lowerDeclared = (
	node: NodeOf<"Call">,
	called: CalledOf<"declared">,
	cx: LowerContext,
	env: Env
): OperandSelect => {
	return cx.evaluationOf(node, env, () => {
		const { item, columns } = calledItem(node, called, node.heading.length, "operand", cx, env)
		if (!isNonEmpty(columns)) {
			defect("a call's heading, its result's fields, of at least one field")
		}
		const noNull = refusingNull(cx, called.name, columns, "a row holding NULL")
		return calledRows(node, columns, [item], [noNull], cx)
	})
}

/** The place of the field a read reads among the fields of the call's row (CallFunctionOver `field`). */
const fieldAt = (called: CalledOf<"field">): number => {
	const at = called.row.indexOf(called.field)
	if (at < 0) {
		defect(`${called.field}, a field of ${called.name}'s row`)
	}
	return at
}

/**
 * The evaluation of a call of a declared function that returns one row, which every read of one of its row's fields
 * reads: its FROM item (calledItem), one row, each attribute of its row type a column, and the refusal of a row holding
 * NULL at any of its fields (refusingNull), a NULL row among them, which PostgreSQL's FROM reads as a row of NULLs.
 */
const evaluationOf = (
	node: NodeOf<"Call">,
	called: CalledOf<"field">,
	cx: LowerContext,
	env: Env
): {
	readonly item: FromSource
	readonly attributes: NonEmptyReadonlyArray<Expr>
	readonly check: Expr
} => {
	const { item, columns } = calledItem(node, called, called.row.length, "set", cx, env)
	if (!isNonEmpty(columns)) {
		defect(`the row of ${called.name}, of at least one field`)
	}
	return {
		item,
		attributes: columns,
		check: refusingNull(cx, called.name, columns, "a row holding NULL")
	}
}

/**
 * A call's evaluation as a read places it itself, where no query around it hosts it: its FROM item, its attributes,
 * and the refusal of a row holding NULL, which the read's WHERE states of the item alone, so PostgreSQL evaluates it
 * where it scans the call, before the read unnests a field (evaluationOf).
 */
const ownEvaluation = (
	node: NodeOf<"Call">,
	called: CalledOf<"field">,
	cx: LowerContext,
	env: Env
): {
	readonly from: ReadonlyArray<FromSource>
	readonly attributes: NonEmptyReadonlyArray<Expr>
	readonly where: ReadonlyArray<Expr>
} => {
	const { item, attributes, check } = evaluationOf(node, called, cx, env)
	return { from: [item], attributes, where: [check] }
}

/**
 * A call's evaluation as a query of its own, which a host places once for every read of its row's fields it holds
 * (HostedEvaluation): `SELECT r3.c3, ..., r3.cn FROM <level>.<function>(<args>) AS r3(c3, ..., cn) WHERE <no NULL>`,
 * one row of the row type's attributes, an array of rows for each field of rows. Its columns are the attributes in
 * their order, `count` of them (evaluationWidth).
 */
export const evaluationQuery = (node: NodeOf<"Call">, cx: LowerContext, env: Env): Select => {
	const called = node.function
	if (called.kind !== "field") {
		defect("an evaluation of a call whose row's fields a query reads")
	}
	return cx.evaluationOf(node, env, () => {
		const { item, attributes, check } = evaluationOf(node, called, cx, env)
		return select(
			keyedSet(
				mapNonEmpty(attributes, (a) => target(a)),
				[item],
				[check],
				"a call's one row"
			)
		)
	})
}

/** The columns of a call's evaluation (evaluationQuery): its row's attributes, one per field of the row. */
export const evaluationWidth = (node: NodeOf<"Call">): number => {
	const called = node.function
	if (called.kind !== "field") {
		defect("an evaluation of a call whose row's fields a query reads")
	}
	return called.row.length
}

/**
 * Whether a field read's call reads nothing outside the read: no outer reference and no recursion's feedback, so its
 * evaluation stands at its statement's WITH, which it may be read from wherever the read stands.
 */
export const readsOnlyParameters = (cx: LowerContext, read: NodeOf<"Call">): boolean =>
	cx.freeRefs(read).size === 0 && !cx.readsFeedback(read)

/**
 * The evaluations a statement holds once each, as MATERIALIZED CTEs `ctes` holds, its WITH's entries
 * (LowerContext.hostStatementEvaluations): every call a read of a field reads that reads only parameters
 * (readsOnlyParameters), one CTE per evaluation key, defined at the first read of it, its body lowered in `root`,
 * after every entry it reads, and read by each read of it under an alias of its own; a call that reads an outer row is
 * no statement's to hold.
 */
export const statementEvaluations = (ctes: Set<Cte>, root: LowerContext): EvaluationLookup => {
	const held = new Map<string, HeldEvaluation>()
	return (read, key, cx) => {
		if (!readsOnlyParameters(cx, read)) {
			return undefined
		}
		const cte = held.getOrInsertComputed(key, () => definedEvaluation(read, root, ctes))
		const alias = cx.relationAlias(originOf(read))
		return {
			from: [definedRefAs(cte, alias)],
			attributes: mapNonEmpty(cte.columns, (c) => col(alias, c))
		}
	}
}

/**
 * The evaluations a statement holds once each for the rows of an attachment's parent (lower/shapes/index.ts
 * pipelinedQuery), its WITH's entries, `ctes`: every call a read of a field reads whose call reads nothing outside it
 * but columns of the parent's delivered rows, nodes of `spine` (no parameter-only call: the statement holds those), one
 * MATERIALIZED CTE per evaluation key, the call evaluated once for each distinct value of the columns it reads among the
 * parent's rows (`parents`' keys):
 *
 *   WITH r9(c1, c2, c3) AS MATERIALIZED (SELECT p.c1, e.c2, e.c3 FROM (<the parents' keys>) AS p(c1),
 *     LATERAL (SELECT ... FROM <level>.<function>(<args at p.c1>) ...) AS e(c2, c3))
 *
 * and each read of it, in any attachment under those rows, reads it at its parent's values, which its environment
 * binds, `LATERAL (SELECT r10.c2, r10.c3 FROM r9 AS r10 WHERE r10.c1 = <the parent's c1>)`. So N attachments of one
 * parent that read one call at the parent's key, each the same function at the same arguments (edullm's sittingItem and
 * servedItem, metis's sittingRead and memberRead: qti-pie's sessionStartOf reads the machine's run of a session's start,
 * Fn.row at the session's key, in each of 44 attachments), call it once per parent row, where each attachment's child
 * evaluated it again: 44 machine calls, 23 MB of statement.
 */
export const parentEvaluations = (
	ctes: Set<Cte>,
	parents: ParentRows,
	spine: ReadonlySet<NodeId>
): EvaluationLookup => {
	const held = new Map<string, ParentEvaluation>()
	return (read, key, cx, env) => {
		const free = cx.freeRefs(read)
		if (
			free.size === 0 ||
			cx.readsFeedback(read) ||
			[...free.keys()].some((id) => !spine.has(id))
		) {
			return undefined
		}
		const readColumns = new Set([...free.values()].flatMap((columns) => [...columns]))
		const demand = parents.heading.filter((c) => readColumns.has(c.name))
		const evaluation = held.getOrInsertComputed(key, () =>
			definedParentEvaluation(read, cx, ctes, parents, demand, spine)
		)
		const origin = originOf(read)
		const at = cx.relationAlias(origin)
		const columns = evaluation.attributes.map(() => cx.supply.column(origin))
		const [first, ...rest] = columns
		if (first === undefined) {
			defect("a call's row, of at least one field")
		}
		const valueAt = (name: FieldName): Expr => {
			for (const [id, named] of free) {
				const value = named.has(name) ? env.columns.get(id)?.get(name) : undefined
				if (value !== undefined) {
					return value
				}
			}
			defect(`the parent's column ${name} in the environment of a read of its evaluation`)
		}
		const query = cx.lateralQuery((inside) =>
			namedQuery(
				select(
					keyedSet(
						evaluation.attributes.map((c) => target(col(at, c))),
						[definedRefAs(evaluation, at)],
						evaluation.keys.map((k) => inside.equal(k.type, col(at, k.column), valueAt(k.name))),
						"a call's one row at its parent's values"
					)
				),
				columns
			)
		)
		const alias = cx.relationAlias(origin)
		return {
			from: [lateralDerived(query, alias, true)],
			attributes: mapNonEmpty([first, ...rest], (c) => col(alias, c))
		}
	}
}

/**
 * A call's evaluation for each parent key (parentEvaluations): its CTE, a set of one row per key, its parent key
 * columns, each the parent's column `name` of `type`, and its attributes' columns, one per field of the call's row.
 */
interface ParentEvaluation extends DefinedCte {
	readonly keys: ReadonlyArray<{
		readonly name: FieldName
		readonly type: ScalarType
		readonly column: string
	}>
	readonly attributes: NonEmptyReadonlyArray<string>
}

/**
 * The call `read` reads evaluated for each distinct value of the parent's columns `demand` (parentEvaluations), a
 * MATERIALIZED CTE of `ctes` entered after every entry its body defines: the parents' keys, and the call LATERAL beside
 * each, its arguments lowered over the key's columns as the parent's.
 */
const definedParentEvaluation = (
	read: NodeOf<"Call">,
	cx: LowerContext,
	ctes: Set<Cte>,
	parents: ParentRows,
	demand: Heading,
	spine: ReadonlySet<NodeId>
): ParentEvaluation => {
	const origin = originOf(read)
	const keys = cx.wrap(parents.keys(demand), demand, origin)
	const keyMap: ColumnMap = keys.map
	const env: Env = envOf([...spine].map((id) => [id, keyMap] as const))
	const width = evaluationWidth(read)
	const evaluated = Array.from({ length: width }, () => cx.supply.column(origin))
	const at = cx.relationAlias(origin)
	const query = select(
		keyedSet(
			[
				...demand.map((c) => target(columnIn(keyMap, c.name))),
				...evaluated.map((c) => target(col(at, c)))
			],
			[
				keys.item,
				lateralDerived(
					cx.lateralQuery((inside) => namedQuery(evaluationQuery(read, inside, env), evaluated)),
					at,
					true
				)
			],
			[],
			"a call's one row at each of its parents' keys"
		)
	)
	const name = cx.relationAlias(origin)
	const keyColumns = demand.map(() => cx.supply.column(origin))
	const [first, ...rest] = Array.from({ length: width }, () => cx.supply.column(origin))
	if (first === undefined) {
		defect("a call's row, of at least one field")
	}
	const columns = [...keyColumns, first, ...rest]
	ctes.add({
		name,
		materialized: "MATERIALIZED",
		query: namedQuery(query, columns)
	})
	return {
		...definedCte(name, columns, query),
		keys: demand.map((c, i) => ({
			name: c.name,
			type: c.type,
			column: defined(keyColumns[i], "a parent key column of the evaluation")
		})),
		attributes: [first, ...rest]
	}
}

/** A call's evaluation a statement holds (definedEvaluation): its CTE, of one column per attribute of the call's row. */
type HeldEvaluation = DefinedCte & { readonly columns: NonEmptyReadonlyArray<string> }

/**
 * A call's evaluation as a MATERIALIZED CTE of `ctes` (evaluationQuery), its body lowered in `cx`, entered after every
 * entry its body defines: its name and columns, one per attribute of the call's row, and its one row, a set.
 */
const definedEvaluation = (
	read: NodeOf<"Call">,
	cx: LowerContext,
	ctes: Set<Cte>
): HeldEvaluation => {
	const query = evaluationQuery(read, cx, emptyEnv)
	const origin = originOf(read)
	const name = cx.relationAlias(origin)
	const [first, ...rest] = Array.from({ length: evaluationWidth(read) }, () =>
		cx.supply.column(origin)
	)
	if (first === undefined) {
		defect("a call's row, of at least one field")
	}
	const columns: NonEmptyReadonlyArray<string> = [first, ...rest]
	ctes.add({ name, materialized: "MATERIALIZED", query: namedQuery(query, columns) })
	return { ...definedCte(name, columns, query), columns }
}

/**
 * A read of a field of a declared function's one row (Fn.row): the rows the field holds for its arguments, a
 * set, each value of its declared type (calledRows), read from the call's evaluation (evaluationOf) by unnesting the
 * field's array of rows.
 *
 *   SELECT DISTINCT r4.c5::<its type>, r4.c6::<its type>
 *     FROM <level>.<function>(<args>) AS r3(c1, c2, c3), LATERAL pg_catalog.unnest(r3.c2) AS r4(c5, c6)
 *     WHERE (pg_catalog.num_nonnulls(r3.c1, r3.c2, r3.c3) = 3 OR <level>.__refuse(...))
 *       AND (pg_catalog.num_nonnulls(r4.c5, r4.c6) = 2 OR <level>.__refuse(...))
 *
 * The call's row is evaluated once for every read of its fields a query around the read hosts
 * (LowerContext.hostedEvaluation): a region's LATERAL item for the reads its occurrences make, a statement's
 * MATERIALIZED CTE for every read of a call over parameters alone; a read no host holds evaluates the call itself, as
 * above. A row holding NULL at any field is refused where it is evaluated, before any field of it is read, so an empty
 * array is a field of no rows, the empty source, and a NULL one never reads as one; a row of a field that holds NULL,
 * a NULL element of the array among them, which unnest reads as a row of NULLs, is refused where the field is read.
 */
const lowerField = (
	node: NodeOf<"Call">,
	called: CalledOf<"field">,
	cx: LowerContext,
	env: Env
): OperandSelect => {
	const hosted = cx.hostedEvaluation(node, cx.evaluationKey(node), env)
	return hosted === undefined
		? cx.evaluationOf(node, env, () =>
				fieldRows(node, called, cx, ownEvaluation(node, called, cx, env))
			)
		: fieldRows(node, called, cx, { ...hosted, where: [] })
}

/**
 * A field read's rows from its call's evaluation, `evaluated`: the evaluation's FROM items, where the read places the
 * evaluation itself, or a host's read of it, beside the field's array unnested (lowerField).
 */
const fieldRows = (
	node: NodeOf<"Call">,
	called: CalledOf<"field">,
	cx: LowerContext,
	evaluated: {
		readonly from: ReadonlyArray<FromSource>
		readonly attributes: NonEmptyReadonlyArray<Expr>
		readonly where: ReadonlyArray<Expr>
	}
): OperandSelect => {
	const array = defined(
		evaluated.attributes[fieldAt(called)],
		"the attribute of the field a read reads"
	)
	const alias = cx.relationAlias(originOf(node))
	const columns = node.heading.map(() => cx.supply.column(originOf(node)))
	const reads = columns.map((c) => col(alias, c))
	if (!isNonEmpty(reads)) {
		defect("a field's heading, of at least one field")
	}
	const rows: FromSource = {
		kind: "function",
		call: call("unnest", [array]),
		alias,
		columns: { kind: "named", names: columns, ordinality: false },
		lateral: evaluated.from.length > 0,
		rows: "operand"
	}
	const noNullRow = refusingNull(
		cx,
		called.name,
		reads,
		`a row holding NULL in field ${called.field}`
	)
	return calledRows(node, reads, [...evaluated.from, rows], [...evaluated.where, noNullRow], cx)
}

/** A split's text, lowered in the scope its call stands in (ir/rel.ts SplitCallOver). */
const splitText = (text: CallValueOver<ScalarExpr>, cx: LowerContext, env: Env): Expr =>
	lowerExpr(cx, text.expr, env)

/**
 * The columns of a split's FROM item, minted for its call's node before its arguments are lowered: the alias they are
 * read under, and `count` columns, each read by its place.
 */
const splitColumns = (node: NodeOf<"Call">, count: number, cx: LowerContext) => {
	const origin = originOf(node)
	const alias = cx.relationAlias(origin)
	const names = Array.from({ length: count }, () => cx.supply.column(origin))
	return {
		alias,
		names,
		read: (i: number): Expr => col(alias, defined(names[i], "a split's column"))
	}
}

/**
 * A split's FROM item: `fn`'s rows under its columns, numbered by a last one where `ordinality` holds, a set: each
 * split's rows are numbered so, or are one row at most, as each split states.
 */
const splitItem = (
	fn: Call,
	columns: { readonly alias: string; readonly names: ReadonlyArray<string> },
	ordinality: boolean
): FromSource => ({
	kind: "function",
	call: fn,
	alias: columns.alias,
	columns: { kind: "named", names: columns.names, ordinality },
	lateral: false,
	rows: "set"
})

/** A split's rows: each column of its heading as `delivered` reads it, from `item`, where `where` holds. */
const splitRows = (
	node: NodeOf<"Call">,
	item: FromSource,
	where: ReadonlyArray<Expr>,
	delivered: (name: string) => Expr,
	what: string
): OperandSelect => {
	const heading = node.heading
	if (!isNonEmpty(heading)) {
		defect(`${what}, a heading of one column or more`)
	}
	return select(
		keyedSet(
			mapNonEmpty(heading, (c) => target(delivered(c.name))),
			[item],
			where,
			what
		)
	)
}

/**
 * The place from 0 of a row a split's WITH ORDINALITY numbers from 1 (lowerTokens, lowerSrcset): its number less 1.
 */
const placeFromZero = (ordinality: Expr): Expr => binary("-", ordinality, lit.int(1, types.bigint))

/**
 * A token split's call (r.tokens): the tokens of its text, each numbered by its place from 0.
 *
 *   SELECT r3.c4 - 1, r3.c3
 *     FROM pg_catalog.unnest(pg_catalog.string_to_array(<the text collapsed>, ' ')) WITH ORDINALITY AS r3(c3, c4)
 *
 * The text collapsed (expr/ops.ts collapsedText) holds its tokens, each run of no XML whitespace, one space apart and
 * none at either end, so its pieces split at the spaces are its tokens in order, and the collapse of a text of
 * whitespace alone is the empty text, whose split is the empty array (PostgreSQL's string_to_array: "If the input
 * string is empty, an empty array is returned"), so it has none. WITH ORDINALITY numbers each piece by its place from
 * 1, so a token's place is its number less 1; two tokens never share one, so the rows are a set its place keys, and no
 * token is NULL.
 */
const lowerTokens = (
	node: NodeOf<"Call">,
	text: CallValueOver<ScalarExpr>,
	cx: LowerContext,
	env: Env
): OperandSelect => {
	const columns = splitColumns(node, 2, cx)
	const { read } = columns
	const item = splitItem(
		call("unnest", [
			call("string_to_array", [collapsedText(splitText(text, cx, env)), lit.text(" ", types.text)])
		]),
		columns,
		true
	)
	return splitRows(
		node,
		item,
		[],
		(name) => {
			if (name === tokensHeading.at) {
				return placeFromZero(read(1))
			}
			if (name === tokensHeading.token) {
				return read(0)
			}
			defect(`a token split's heading of its place and its token, not ${name}`)
		},
		"a token split's rows"
	)
}

/**
 * A separator split's call (r.split): the pieces of its text between its separator's occurrences, each numbered by its
 * place from 0.
 *
 *   SELECT r3.c4 - 2, r3.c3
 *     FROM pg_catalog.string_to_table(<separator> || <the text>, <separator>) WITH ORDINALITY AS r3(c3, c4)
 *    WHERE r3.c4 > 1
 *
 * string_to_table splits its text at each occurrence of the separator, the empty pieces kept, and yields no piece of
 * the empty text ("If the input string is empty, ... no rows"), where the split's own reading is one empty piece. The
 * separator written before the text makes it never empty and its first piece the empty one before that separator,
 * which the WHERE drops, so the pieces that stay are the text's: n occurrences give n + 1, the empty text one empty
 * piece, as JavaScript's String.prototype.split reads it. The separator is one Unicode scalar value, so an occurrence of
 * its UTF-8 bytes is the character itself, never bytes inside another. WITH ORDINALITY numbers each piece from 1, so a
 * kept piece's place is its number less 2; two pieces never share one, so the rows are a set its place keys.
 */
const lowerPieces = (
	node: NodeOf<"Call">,
	separator: string,
	text: CallValueOver<ScalarExpr>,
	cx: LowerContext,
	env: Env
): OperandSelect => {
	const columns = splitColumns(node, 2, cx)
	const { read } = columns
	const written = lit.text(separator, types.text)
	const item = splitItem(
		call("string_to_table", [binary("||", written, splitText(text, cx, env)), written]),
		columns,
		true
	)
	return splitRows(
		node,
		item,
		[binary(">", read(1), lit.int(1, types.bigint))],
		(name) => {
			if (name === piecesHeading.at) {
				return binary("-", read(1), lit.int(2, types.bigint))
			}
			if (name === piecesHeading.piece) {
				return read(0)
			}
			defect(`a separator split's heading of its place and its piece, not ${name}`)
		},
		"a separator split's rows"
	)
}

/**
 * A rest's call (r.rest): the text after its prefix, one row where the text starts with the prefix, none where it does
 * not.
 *
 *   SELECT r3.c3
 *     FROM pg_catalog."substring"(<the text>, pg_catalog.char_length(<the prefix>) + 1) AS r3(c3)
 *    WHERE pg_catalog.starts_with(<the text>, <the prefix>)
 *
 * starts_with compares code points under the database's C.UTF-8 collation, and substring from the prefix's length in
 * code points, plus 1, is every code point past it: the text itself after the empty prefix, the empty text after the
 * text. The one row is the rest, which the call's arguments determine.
 */
const lowerRest = (
	node: NodeOf<"Call">,
	split: { readonly text: CallValueOver<ScalarExpr>; readonly prefix: CallValueOver<ScalarExpr> },
	cx: LowerContext,
	env: Env
): OperandSelect => {
	const columns = splitColumns(node, 1, cx)
	const { read } = columns
	const text = splitText(split.text, cx, env)
	const prefix = splitText(split.prefix, cx, env)
	const item = splitItem(
		call("substring", [
			text,
			binary("+", call("char_length", [prefix]), lit.int(1, types.integer))
		]),
		columns,
		false
	)
	return splitRows(
		node,
		item,
		[call("starts_with", [text, prefix])],
		(name) => {
			if (name === restHeading.rest) {
				return read(0)
			}
			defect(`a rest's heading of its rest, not ${name}`)
		},
		"a rest's rows"
	)
}

/**
 * A decoded path's call (r.decodedPath): the path its text spells, one row, or none where it spells none.
 *
 *   SELECT r3.c3 FROM pg_catalog.unnest(<schema>.<decodedPath>(<the text>)) AS r3(c3)
 *
 * The installation's library function decodedPath (physical/ddl/library.ts) returns the decoded path as an array of it,
 * or of none where the text is no percent-encoding of a path, so its elements are the split's rows, the one row its
 * argument determines.
 */
const lowerDecodedPath = (
	node: NodeOf<"Call">,
	text: CallValueOver<ScalarExpr>,
	cx: LowerContext,
	env: Env
): OperandSelect => {
	const columns = splitColumns(node, 1, cx)
	const { read } = columns
	const library = cx.names.library("decodedPath")
	const item = splitItem(
		call("unnest", [qualifiedCall(library, [splitText(text, cx, env)])]),
		columns,
		false
	)
	return splitRows(
		node,
		item,
		[],
		(name) => {
			if (name === decodedPathHeading.path) {
				return read(0)
			}
			defect(`a decoded path's heading of its path, not ${name}`)
		},
		"a decoded path's rows"
	)
}

/**
 * A target within a base's call (r.resolvedWithin): the reference's target resolved against its base, one row, or none
 * where a `..` of the path its resolution walks climbs past that path's root.
 *
 *   SELECT r3.c3 FROM pg_catalog.unnest(<schema>.<resolvedWithin>(<the base>, <the reference>)) AS r3(c3)
 *
 * The installation's library function resolvedWithin (physical/ddl/library.ts) returns the target as an array of it, or
 * of none where the walk climbs, so its elements are the split's rows, the one row its arguments determine.
 */
const lowerResolvedWithin = (
	node: NodeOf<"Call">,
	split: {
		readonly base: CallValueOver<ScalarExpr>
		readonly reference: CallValueOver<ScalarExpr>
	},
	cx: LowerContext,
	env: Env
): OperandSelect => {
	const columns = splitColumns(node, 1, cx)
	const { read } = columns
	const library = cx.names.library("resolvedWithin")
	const item = splitItem(
		call("unnest", [
			qualifiedCall(library, [splitText(split.base, cx, env), splitText(split.reference, cx, env)])
		]),
		columns,
		false
	)
	return splitRows(
		node,
		item,
		[],
		(name) => {
			if (name === resolvedWithinHeading.target) {
				return read(0)
			}
			defect(`a target within a base's heading of its target, not ${name}`)
		},
		"a target within a base's rows"
	)
}

/**
 * A split at the last separator's call (r.splitLast): the text before the last occurrence of its separator and the text
 * after it, one row where the text holds the separator, none where it does not.
 *
 *   SELECT pg_catalog."left"(<the text>, - r3.c3), pg_catalog."right"(<the text>, r3.c3 - 1)
 *     FROM pg_catalog.strpos(pg_catalog.reverse(<the text>), <separator>) AS r3(c3)
 *    WHERE r3.c3 > 0
 *
 * reverse() reverses the text by code points, a multibyte character kept whole (varlena.c text_reverse), and the
 * separator is one Unicode scalar value, its own reversal, so strpos finds in the reversal the text's last occurrence
 * of it, at its place counted in code points from the text's end, from 1, and 0 where the text holds none, which the
 * WHERE drops. The text before it is every code point but the last that many, and the text after it the last that many
 * less one: the text is the two joined by the separator, and the text after holds no separator. strpos and reverse
 * read UTF-8, where an occurrence of a scalar value's bytes is the character itself, never bytes inside another, so
 * the code points they count are the text's. The one row is the split, which the call's argument determines.
 */
const lowerSplitLast = (
	node: NodeOf<"Call">,
	separator: string,
	split: CallValueOver<ScalarExpr>,
	cx: LowerContext,
	env: Env
): OperandSelect => {
	const columns = splitColumns(node, 1, cx)
	const { read } = columns
	const text = splitText(split, cx, env)
	const item = splitItem(
		call("strpos", [call("reverse", [text]), lit.text(separator, types.text)]),
		columns,
		false
	)
	return splitRows(
		node,
		item,
		[binary(">", read(0), lit.int(0, types.integer))],
		(name) => {
			if (name === splitLastHeading.before) {
				return call("left", [text, { kind: "negate", expr: read(0) }])
			}
			if (name === splitLastHeading.after) {
				return call("right", [text, binary("-", read(0), lit.int(1, types.integer))])
			}
			defect(`a split at the last separator's heading of its two sides, not ${name}`)
		},
		"a split at the last separator's rows"
	)
}

/** The global flag of a PostgreSQL regular expression function: every match in order, each after the one before. */
const everyMatch = "g"

/**
 * A srcset split's call (r.srcset): its image candidates as the HTML Standard's "parse a srcset attribute" reads them,
 * each numbered by its place from 0.
 *
 *   SELECT r3.c4 - 1, r3.c3[1], r3.c3[2], r3.c3[3]
 *     FROM pg_catalog.regexp_matches(<the text>, <candidate>, 'g') WITH ORDINALITY AS r3(c3, c4)
 *
 * The candidate expression (scalar/regex/srcset.ts srcsetCandidateRegex) captures a candidate's lead, url and
 * descriptor, and its matches in order, the global flag's, are the candidates in order, so each match's captures are
 * its candidate's pieces, none NULL, since each group takes part in every match, and a text of whitespace and commas
 * alone has none. WITH ORDINALITY numbers each match from 1, so a candidate's place is its number less 1; two candidates
 * never share one, so the rows are a set its place keys. regexp_matches reads code points under the database's
 * C.UTF-8, so its classes are the characters the grammar names, and a multibyte character is one of them.
 */
const lowerSrcset = (
	node: NodeOf<"Call">,
	text: CallValueOver<ScalarExpr>,
	cx: LowerContext,
	env: Env
): OperandSelect => {
	const columns = splitColumns(node, 2, cx)
	const { read } = columns
	const item = splitItem(
		call("regexp_matches", [
			splitText(text, cx, env),
			lit.text(srcsetCandidateRegex, types.text),
			lit.text(everyMatch, types.text)
		]),
		columns,
		true
	)
	const captured = (group: number): Expr => ({
		kind: "subscript",
		array: read(0),
		index: lit.int(group, types.integer)
	})
	return splitRows(
		node,
		item,
		[],
		(name) => {
			switch (name) {
				case srcsetHeading.at:
					return placeFromZero(read(1))
				case srcsetHeading.lead:
					return captured(1)
				case srcsetHeading.url:
					return captured(2)
				case srcsetHeading.descriptor:
					return captured(3)
				default:
					return defect(
						`a srcset split's heading of its place, lead, url and descriptor, not ${name}`
					)
			}
		},
		"a srcset split's rows"
	)
}

/**
 * A srcset's trail's call (r.srcsetTrail): what follows its last image candidate, one row.
 *
 *   SELECT r3.c3 FROM pg_catalog.regexp_replace(<the text>, <candidate>, '', 'g') AS r3(c3)
 *
 * The candidates are the matches of the candidate expression in order, each from the end of the one before, the first
 * from the text's start (lowerSrcset), so they cover the text up to the last one's end, and removing every one of them
 * leaves what follows it: the trail, the whole text where it holds none. The one row is the trail, which the call's
 * argument determines.
 */
const lowerSrcsetTrail = (
	node: NodeOf<"Call">,
	text: CallValueOver<ScalarExpr>,
	cx: LowerContext,
	env: Env
): OperandSelect => {
	const columns = splitColumns(node, 1, cx)
	const { read } = columns
	const item = splitItem(
		call("regexp_replace", [
			splitText(text, cx, env),
			lit.text(srcsetCandidateRegex, types.text),
			lit.text("", types.text),
			lit.text(everyMatch, types.text)
		]),
		columns,
		false
	)
	return splitRows(
		node,
		item,
		[],
		(name) => {
			if (name === srcsetTrailHeading.trail) {
				return read(0)
			}
			defect(`a srcset's trail's heading of its trail, not ${name}`)
		},
		"a srcset's trail's rows"
	)
}

/** A split's rows (ir/rel.ts TextSplit), by its kind. */
const lowerSplit = (
	node: NodeOf<"Call">,
	split: SplitCallOver<ScalarExpr>,
	cx: LowerContext,
	env: Env
): OperandSelect => {
	switch (split.kind) {
		case "tokens":
			return lowerTokens(node, split.text, cx, env)
		case "pieces":
			return lowerPieces(node, split.separator, split.text, cx, env)
		case "rest":
			return lowerRest(node, split, cx, env)
		case "decodedPath":
			return lowerDecodedPath(node, split.text, cx, env)
		case "resolvedWithin":
			return lowerResolvedWithin(node, split, cx, env)
		case "splitLast":
			return lowerSplitLast(node, split.separator, split.text, cx, env)
		case "srcset":
			return lowerSrcset(node, split.text, cx, env)
		case "srcsetTrail":
			return lowerSrcsetTrail(node, split.text, cx, env)
	}
}

/**
 * A series' call (r.series): each integer from its low end to its high end, both included, none where the low end lies
 * above the high end.
 *
 *   SELECT r3.c3 FROM pg_catalog.generate_series(<low>::<type>, <high>::<type>) AS r3(c3)
 *
 * Each end is cast to the element's type's base, the common type the checker gave them, so generate_series is the one
 * overload of that type; it yields every value from the low end to the high end stepping by 1, each once, so the rows
 * are a set its one column keys, and none is NULL (an end is never NULL). Each element lies between its row's ends,
 * which is what a rule reads of it (check/checker.ts Checker.series).
 */
const lowerSeries = (
	node: NodeOf<"Call">,
	called: CalledOf<"series">,
	cx: LowerContext,
	env: Env
): OperandSelect => {
	const end = (value: CallValueOver<ScalarExpr>): Expr =>
		cast(lowerExpr(cx, value.expr, env), cx.baseTypeRef(value.type))
	const origin = originOf(node)
	const alias = cx.relationAlias(origin)
	const element = cx.supply.column(origin)
	const item: FromSource = {
		kind: "function",
		call: call("generate_series", [end(called.low), end(called.high)]),
		alias,
		columns: { kind: "named", names: [element], ordinality: false },
		lateral: false,
		rows: "set"
	}
	const [column, ...more] = node.heading
	if (column?.name !== seriesHeading.at || more.length > 0) {
		defect("a series' heading, its element")
	}
	return select(keyedSet([target(col(alias, element))], [item], [], "a series' rows"))
}

/**
 * An arm's call (V.arm): the fields of the arm `handle` of its value, one row where the value's tag is that arm, none
 * where it is another.
 *
 *   SELECT (<the value>)."<attribute>", … WHERE (<the value>)."tag" = <the arm's code>
 *
 * Each field is read from its attribute of the variant's composite (ir/physical.ts variantAttributes), which the
 * variant's domain holds present wherever the tag names its arm, so no column of the row is NULL; the one row is a
 * function of the value, which the call's argument determines.
 */
const lowerArm = (
	node: NodeOf<"Call">,
	called: CalledOf<"arm">,
	cx: LowerContext,
	env: Env
): OperandSelect => {
	const a = called.value
	const base = baseOf(a.type)
	if (base.carrier !== "variant") {
		defect("an arm's value, a variant's")
	}
	const value = lowerExpr(cx, a.expr, env)
	const arm = defined(
		variantAttributes(base.variant, cx.names.codes).find((x) => x.handle === called.handle),
		`the arm ${called.handle} of variant ${base.variant.name}`
	)
	const heading = node.heading
	if (!isNonEmpty(heading)) {
		defect("an arm's rows, a heading of one column or more")
	}
	return select(
		keyedSet(
			mapNonEmpty(heading, (c) =>
				target({
					kind: "attribute",
					record: value,
					attribute: defined(
						arm.fields.find((f) => f.field.name === c.name),
						`the field ${c.name} of the arm ${called.handle}`
					).attribute
				})
			),
			[],
			[
				eq(
					{ kind: "attribute", record: value, attribute: variantTagAttribute },
					lit.int(arm.code, types.smallint)
				)
			],
			"an arm's rows"
		)
	)
}

/**
 * Call: the rows a function returns for its arguments, a set, by its function (ir/rel.ts CallFunctionOver): a declared
 * function's (lowerDeclared), a field's of a declared function's one row (lowerField), one of grizzle's splits'
 * (lowerSplit), a series' (lowerSeries), or a variant's arm's (lowerArm).
 */
const lowerCall: NodeLowerer<"Call"> = (node, cx, env) => {
	const called = node.function
	switch (called.kind) {
		case "declared":
			return lowerDeclared(node, called, cx, env)
		case "field":
			return lowerField(node, called, cx, env)
		case "split":
			return lowerSplit(node, called.split, cx, env)
		case "series":
			return lowerSeries(node, called, cx, env)
		case "arm":
			return lowerArm(node, called, cx, env)
	}
}

/** This kind's entry of the conservative kind table (dispatch.ts). */
export const callLowering: Lowerers<"Call"> = { Call: lowerCall }
