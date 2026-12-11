/**
 * An insert's stamps (ir/instant.ts): the fields its rows leave out, each stamped from its head at the row's key there
 * (ir/instant.ts stampAt): an instant with the call's instant of its clock's scope, `greatest(c, h + 1)`, c the
 * installation's reading of the database's clock in microseconds (physical/ddl/clock.ts) and h the key's head, the last
 * instant stamped in the scope at it, none for a key never stamped; a place with `coalesce(h + 1, 0)`, h the greatest
 * place its group holds, read from the group's rows. The head is the key's row of the head's table, which the head's
 * stamp function locks, and reads where it is a clock's (physical/ddl/stamps.ts).
 *
 * Its input is read once, then each head's stamps are taken once per key, each key read once from the input's distinct
 * keys, so the stamps are keyed by their key and want no second duplicate elimination, and the input is read again
 * with them, so every statement after reads complete facts, the input's own fields and the stamped ones alike:
 *
 *   "<input>"("<x1>", …) AS (<the input's read of the fields it carries>),
 *   "<stamps>"("<c1>", …, "<at>") AS MATERIALIZED (
 *     SELECT "<s>"."<key 1>", …, "<s>"."<at>"
 *     FROM (SELECT (COALESCE(array_agg("<d>"."<c1>" ORDER BY "<d>"."<c1>", …), '{}'::<type 1>[]))::<type 1>[], …
 *           FROM (SELECT DISTINCT "<input>"."<x1>", … FROM "<input>") AS "<d>"("<c1>", …)) AS "<a>"("<a1>", …),
 *          LATERAL "<schema>"."<stamp>"("<a>"."<a1>", …) AS "<s>"),
 *   "<r1>"(…) AS (SELECT "<input>"."<x1>", …, "<stamps>"."<at>" FROM "<input>" JOIN "<stamps>" ON
 *     "<input>"."<x1>" = "<stamps>"."<c1>" AND …)
 *
 * Each insert's CTE of a head's stamps calls the function once, MATERIALIZED, and the function stamps each key once a
 * call, returning a head its own call advanced as it stands, so the parts of one call that stamp one scope at one key,
 * a clock's own rows, its references' and every other clock's of the scope alike, in one statement or several, stamp
 * one instant; so do a place's, one place for every row of the call in its group. It locks each key's head until the
 * call ends, so two calls that stamp one key take turns at every level, the later stamping after the earlier's head,
 * and calls that stamp different keys wait on nothing of each other's. The clock is no argument of the call's: the
 * stamp reads the installation's own (physical/ddl/clock.ts), the call's transaction_timestamp(), one value in every
 * statement of the call, or a moved Db's stated instant where its login may move the clock.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	concatNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { Identifier } from "#compiler/core/ids.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { FieldDesc } from "#compiler/ir/desc.ts"
import {
	type Computed,
	type Head,
	type HeadStamp,
	headKey,
	headNameOf,
	headStamped,
	headText,
	sameStamp,
	type Stamped,
	stampAt
} from "#compiler/ir/instant.ts"
import type { LawField } from "#compiler/ir/law.ts"
import { fieldColumnType } from "#compiler/ir/physical.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { emptyEnv } from "#compiler/lower/conservative/context.ts"
import { lowerExpr } from "#compiler/lower/conservative/expr/index.ts"
import type {
	Cte,
	Expr,
	FromItem,
	FunctionParam,
	JoinStep,
	OperandSelect,
	ReturnsTable
} from "#compiler/sql/ast.ts"
import {
	and,
	arrayOf,
	asc,
	cast,
	col,
	core,
	cteRef,
	derived,
	distinctCore,
	eq,
	operandSelect,
	provedCore,
	qualifiedCall,
	select,
	target,
	targetAs,
	rowsArray,
	type RowsOrder
} from "#compiler/sql/build.ts"
import { internal, namedBody, namedQuery } from "#compiler/sql/naming.ts"
import type { FieldColumns } from "#compiler/write/defined.ts"
import { written } from "#compiler/write/family/keyset.ts"
import type { WriteContext } from "#compiler/write/insert/statement.ts"

/** One head's stamps of an insert: its stamp source, the stamped fields it fills, and its CTE's names. */
interface StampGroup extends HeadStamps {
	readonly stamp: HeadStamp
	readonly fields: NonEmptyReadonlyArray<LawField>
}

/** A head's stamps as a CTE: its name, a column for each field of the head's child, in the head's child order, and the
 * stamp's column. */
export interface HeadStamps {
	readonly name: string
	readonly child: NonEmptyReadonlyArray<string>
	readonly at: string
}

/** Every clock head table's column of each key's last instant (identity.headInstant). */
const instantColumn: Identifier<"headInstant"> = identifierOf(identity.headInstant())

/** The column of a head's table that holds each key's last value, and its value's type and descriptor
 * (physical/ddl/stamps.ts): a clock head's `__instant`, of its instants', and a place's own field's. */
export const headValue = (
	head: Head
): { readonly column: string; readonly type: ScalarType; readonly desc: FieldDesc } =>
	head.kind === "clock"
		? { column: instantColumn, type: head.type, desc: head.desc }
		: { column: head.field.column, type: head.field.type, desc: head.field.desc }

/** A head's stamp function's parameters: an array of each key field's values, in key order, `__children_1` the first,
 * and nothing else: a clock's reading is the installation's own (physical/ddl/clock.ts), never its caller's. A declared
 * name never starts with `__`, so no column the function's statement names is one of them. */
export const stampParams = (
	head: Head,
	columnType: (field: LawField) => TypeRef
): NonEmptyReadonlyArray<FunctionParam> =>
	mapNonEmpty(headKey(head), (field, at): FunctionParam => {
		const array = arrayOf(columnType(field))
		if (array === undefined) {
			defect(`a head's key field ${field.name} of a type with an array`)
		}
		return { name: `__children_${at + 1}`, type: array }
	})

/** The column of a stamp function's result that holds its `i`th key field's value (stampOutput). */
const stampedKeyColumn = (i: number): string => `__stamped_${i + 1}`

/** The column of a stamp function's result that holds each key's stamp (stampOutput). */
const stampColumn = "__stamp"

/**
 * What a head's stamp function returns, a row a key it stamped: the key's fields, `__stamped_1` the first, then its
 * stamp, `__stamp`, and nothing else of the head, so a caller learns of a key only the stamp it takes there, never who
 * stamped it last (physical/ddl/stamps.ts). The columns are named apart from the head's, every one starting `__`, which
 * no declared name does, so no PL/pgSQL variable they make shadows a column the function's body reads.
 */
export const stampOutput = (
	head: Head,
	columnType: (field: LawField) => TypeRef,
	stampType: TypeRef
): ReturnsTable => ({
	table: [
		...mapNonEmpty(headKey(head), (field, i): FunctionParam => ({
			name: stampedKeyColumn(i),
			type: columnType(field)
		})),
		{ name: stampColumn, type: stampType }
	]
})

/**
 * The CTE `names` of `head`'s stamps at each key `children` holds, one row a key, its columns in the head's key order
 * (see the module's header): the rows the head's stamp function returns (physical/ddl/stamps.ts), called once with the
 * keys' arrays, each aggregated in key order and cast to its key field's column type. The function returns each key's
 * stamp, a clock's `greatest(c, h + 1)` and a place's `coalesce(h + 1, 0)`, each stamp written at its value's type.
 * `children` holds each key once, so the function meets each key's head once.
 */
export const headStampsCte = (
	w: WriteContext,
	head: Head,
	names: HeadStamps,
	children: OperandSelect
): Cte => {
	const distinct = w.cx.supply.relation(internal("stamped children"))
	const arrays = w.cx.supply.relation(internal("stamped children's arrays"))
	const stamped = w.cx.supply.relation(internal("stamped heads"))
	const columnType = (f: LawField): TypeRef => fieldColumnType(w.names, f.type).type
	const params = stampParams(head, columnType)
	const order: RowsOrder = {
		kind: "ordered",
		by: mapNonEmpty(names.child, (c) => asc(col(distinct, c)))
	}
	const aggregated = mapNonEmpty(headKey(head), (_, i) => {
		const array = defined(params[i], "a stamped child's array parameter").type
		return {
			column: w.cx.supply.column(internal("stamped child's array")),
			value: cast(
				rowsArray(col(distinct, defined(names.child[i], "a stamped child column")), array, order),
				array
			)
		}
	})
	const fn = w.names.stamp(headNameOf(head))
	const value = headValue(head)
	return {
		name: names.name,
		materialized: "MATERIALIZED",
		query: namedBody(
			select(
				provedCore(
					"keyed",
					[
						...mapNonEmpty(headKey(head), (_, i) => target(col(stamped, stampedKeyColumn(i)))),
						target(written(w, col(stamped, stampColumn), value.type))
					],
					[
						derived(
							operandSelect(
								core(
									aggregated.map((a) => targetAs(a.value, a.column)),
									[derived(namedQuery(children, names.child), distinct, false)],
									[]
								)
							),
							arrays,
							false
						),
						{
							kind: "function",
							call: qualifiedCall(
								{ kind: "qualified", schema: fn.schema, name: fn.name, volatility: "VOLATILE" },
								aggregated.map((a) => col(arrays, a.column))
							),
							alias: stamped,
							columns: { kind: "named", names: [], ordinality: false },
							lateral: true,
							rows: "operand"
						}
					],
					[]
				)
			),
			[...names.child, names.at]
		)
	}
}

/** The names of a head's stamps' CTE, allocated from its statement's names (`w.cx.supply`): its relation, a column per field of its key, and the
 * stamp's column. */
export const headStampsNames = (w: WriteContext, head: Head): HeadStamps => ({
	name: w.cx.supply.relation(internal(`stamps of ${headText(head)}`)),
	child: mapNonEmpty(headKey(head), () => w.cx.supply.column(internal("stamped child"))),
	at: w.cx.supply.column(internal("stamp"))
})

/** A computed record's values as a CTE (ir/instant.ts Computed): its name, and a column for each of its fields, by the
 * field's name. */
export interface CallValues {
	readonly computed: Computed
	readonly name: string
	readonly columns: ReadonlyMap<string, string>
}

/** The names of a computed record's CTE, allocated from its statement's names (`w.cx.supply`): its relation and a column per field. */
export const callValuesNames = (w: WriteContext, computed: Computed): CallValues => ({
	computed,
	name: w.cx.supply.relation(internal("computed values")),
	columns: new Map(
		computed.fields.map(
			({ field }) => [field.name, w.cx.supply.column(internal("computed value"))] as const
		)
	)
})

/** The column of `values` that holds its record's field `from`. */
export const callColumn = (values: CallValues, from: string): string =>
	defined(values.columns.get(from), `the computed value ${from}`)

/**
 * The CTE `values` of its computed record, its one row: each field's expression over the call's scalar parameters and
 * its clock reading, written at its field's type, MATERIALIZED, so the call evaluates the record once, and every row
 * that carries one of its fields joins that one row.
 */
export const callValuesCte = (w: WriteContext, values: CallValues): Cte => ({
	name: values.name,
	materialized: "MATERIALIZED",
	query: namedBody(
		select(
			provedCore(
				"oneRow",
				mapNonEmpty(values.computed.fields, ({ field, expr }) =>
					target(written(w, lowerExpr(w.cx, expr, emptyEnv), field.type))
				),
				[],
				[]
			)
		),
		values.computed.fields.map(({ field }) => callColumn(values, field.name))
	)
})

/**
 * The CTEs of an insert's stamped input (see the module's header) after `input`, the CTE of the input's read of every
 * field it holds before a stamp, each under its column of `out.columns`: each computed record's values, read once
 * (`callValuesCte`); each head's stamps, its children read from the input's rows and the call's values; then the input
 * whole as `out`, every field of `fields` under its column of `columns`, a stamped field's from its head's stamps, a
 * computed one's from the call's values, which every row joins.
 */
export const stampedInput = (
	w: WriteContext,
	input: string,
	stamps: NonEmptyReadonlyArray<Stamped>,
	out: {
		readonly name: string
		readonly fields: ReadonlyArray<LawField>
		readonly columns: FieldColumns<string>
	}
): NonEmptyReadonlyArray<Cte> => {
	const calls: Array<CallValues> = []
	for (const { stamp } of stamps) {
		if (stamp.kind === "call" && !calls.some((c) => c.computed === stamp.computed)) {
			calls.push(callValuesNames(w, stamp.computed))
		}
	}
	const groups: Array<StampGroup> = []
	for (const s of headStamped(stamps)) {
		const known = groups.findIndex((g) => sameStamp(g.stamp, s.stamp))
		const group = groups[known]
		if (group !== undefined) {
			groups[known] = { ...group, fields: [...group.fields, s.field] }
			continue
		}
		groups.push({
			stamp: s.stamp,
			fields: [s.field],
			...headStampsNames(w, stampAt(s.stamp).head)
		})
	}
	/** A field the call computes, with the CTE of its record's values and its column there. */
	const calledOf = (
		f: LawField
	): { readonly name: string; readonly column: string } | undefined => {
		for (const { field, stamp } of stamps) {
			if (stamp.kind !== "call" || field.name !== f.name) {
				continue
			}
			const values = defined(
				calls.find((c) => c.computed === stamp.computed),
				"a computed record's values"
			)
			return { name: values.name, column: callColumn(values, stamp.from) }
		}
		return undefined
	}
	/** A field of a row of the input, before its heads stamp it: its input's, or the call's value. */
	const inCol = (f: LawField): Expr => {
		const called = calledOf(f)
		return called === undefined ? col(input, out.columns.of(f)) : col(called.name, called.column)
	}
	/** The input's rows beside the call's values, which every row joins, their one row each. */
	const [firstCall, ...moreCalls] = calls
	const withCalls: FromItem =
		firstCall === undefined
			? cteRef(input)
			: {
					kind: "joins",
					first: cteRef(input),
					steps: mapNonEmpty([firstCall, ...moreCalls], (c) => ({
						kind: "cross",
						source: cteRef(c.name)
					}))
				}
	const stampCtes = groups.map((g): Cte => {
		const { head, key } = stampAt(g.stamp)
		return headStampsCte(
			w,
			head,
			g,
			select(
				distinctCore(
					mapNonEmpty(key, (f) => target(inCol(f))),
					[key.some((f) => calledOf(f) !== undefined) ? withCalls : cteRef(input)],
					[]
				)
			)
		)
	})
	const groupOf = (f: LawField): StampGroup | undefined =>
		groups.find((g) => g.fields.some((s) => s.name === f.name))
	const [first, ...more] = groups
	const from: FromItem =
		first === undefined
			? withCalls
			: {
					kind: "joins",
					first: cteRef(input),
					steps: concatNonEmpty(
						calls.map((c): JoinStep => ({ kind: "cross", source: cteRef(c.name) })),
						mapNonEmpty([first, ...more], (g): JoinStep => ({
							kind: "on",
							source: cteRef(g.name),
							on: and(
								mapNonEmpty(stampAt(g.stamp).key, (f, i) =>
									eq(inCol(f), col(g.name, defined(g.child[i], "a stamped key column")))
								)
							)
						}))
					)
				}
	const whole = select(
		provedCore(
			"keyed",
			out.fields.map((f) => {
				const g = groupOf(f)
				return target(g === undefined ? inCol(f) : col(g.name, g.at))
			}),
			[from],
			[]
		)
	)
	return appendNonEmpty([...calls.map((c) => callValuesCte(w, c)), ...stampCtes], {
		name: out.name,
		materialized: "planner",
		query: namedBody(whole, out.columns.columns)
	})
}
