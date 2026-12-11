/**
 * What the among items' property reads (bind-among.test.ts): its statement, a read of S beside a LATERAL step over T,
 * each level restricting its rows by a membership of several columns, and the classes of columns the bound statement
 * equates.
 */

import { Array as Arr } from "effect"
import type {
	Among,
	Expr,
	FromItem,
	FromSource,
	OperandSelect,
	Select,
	SqlStatement
} from "#compiler/sql/ast.ts"
import { readConditions, selectColumns } from "#compiler/sql/ast.ts"
import {
	amongInside,
	col,
	keyedRead,
	keyedSet,
	operandSelect,
	select,
	table,
	target,
	targetAs
} from "#compiler/sql/build.ts"
import { withAmong } from "#compiler/sql/identity.ts"
import { identityHooks, probedKeyAt, transformStatement } from "#compiler/sql/transform.ts"
import { writtenCorrelated } from "#compiler/sql/written.ts"
import { derivedAs } from "#test/support/sql.ts"

/** How many columns a level's membership reads. */
type Arity = 2 | 3

/** The arity of the outer level's membership, the read of S beside the step's, and of the step's own, over T. */
export interface AmongCase {
	readonly outer: Arity
	readonly inner: Arity
}

/** The step's outputs, T's columns: a and b, and f at arity 3, each membership's columns over T in order. */
export const tColumns = (arity: Arity): Arr.NonEmptyReadonlyArray<string> =>
	arity === 2 ? ["a", "b"] : ["a", "b", "f"]

/** S's columns the step's membership's rows deliver: k and w, and k again at arity 3, S holding two. */
const sColumns = (arity: Arity): Arr.NonEmptyReadonlyArray<string> =>
	arity === 2 ? ["k", "w"] : ["k", "w", "k"]

/** A membership's rows: `SELECT DISTINCT <alias>.<key>, ... FROM app.<relation> AS <alias>`. */
interface RowsOf {
	readonly relation: "s" | "t"
	readonly alias: string
	readonly keys: Arr.NonEmptyReadonlyArray<string>
}

/** `(<alias>.<column>, ...) among <rows>`, each column compared with its key. */
const amongOf = (alias: string, columns: Arr.NonEmptyReadonlyArray<string>, rows: RowsOf): Among =>
	amongInside(writtenCorrelated, () => ({
		columns: Arr.map(Arr.zip(columns, rows.keys), ([c, k]) => ({
			expr: col(alias, c),
			key: col(rows.alias, k),
			schema: undefined
		})),
		from: [table("app", rows.relation, rows.alias)],
		where: []
	}))

/**
 * SELECT s1.k, d.a FROM app.s AS s1, LATERAL (SELECT t1.a, t1.b, t1.f FROM app.t AS t1 WHERE (t1.a, t1.b[, t1.f])
 * among (SELECT DISTINCT s2.k, s2.w[, s2.k] FROM app.s AS s2) OFFSET 0) AS d WHERE (d.a, d.b[, d.f]) among (SELECT
 * DISTINCT t9.a, t9.b[, t9.f] FROM app.t AS t9).
 */
export const amongStatementOf = (c: AmongCase): Select => {
	const step: OperandSelect = {
		...operandSelect(
			withAmong(
				keyedRead(
					[
						targetAs(col("t1", "a"), "a"),
						targetAs(col("t1", "b"), "b"),
						targetAs(col("t1", "f"), "f")
					],
					[table("app", "t", "t1")],
					[]
				),
				[amongOf("t1", tColumns(c.inner), { relation: "s", alias: "s2", keys: sColumns(c.inner) })]
			)
		),
		fence: "barrier"
	}
	return select(
		withAmong(
			keyedSet(
				[
					target(col("s1", "k")),
					target(col("d", "a")),
					target(col("d", "b")),
					target(col("d", "f"))
				],
				[table("app", "s", "s1"), derivedAs(step, "d", true)],
				[],
				"a read of S beside its step's rows of T"
			),
			[amongOf("d", tColumns(c.outer), { relation: "t", alias: "t9", keys: tColumns(c.outer) })]
		)
	)
}

/** The sources a level's FROM reads, each join chain's in order. */
export const sourcesOf = (from: ReadonlyArray<FromItem>): ReadonlyArray<FromSource> =>
	Arr.flatMap(from, (item): ReadonlyArray<FromSource> =>
		item.kind === "joins" ? [item.first, ...Arr.map(item.steps, (s) => s.source)] : [item]
	)

/** Every source of every level of the statement. */
export const allSources = (statement: SqlStatement): ReadonlyArray<FromSource> => {
	const sources: Array<FromSource> = []
	transformStatement(statement, {
		...identityHooks,
		core: (c) => {
			for (const source of sourcesOf(c.from)) {
				sources.push(source)
			}
			return c
		}
	})
	return sources
}

/** A column reference's name, `<alias>.<column>`, none for any other expression. */
const named = (e: Expr): string | undefined =>
	e.kind === "column" && e.table !== undefined ? `${e.table}.${e.column}` : undefined

/**
 * Whether the statement equates two columns, `<alias>.<column>`, by the classes of its equalities: each of two
 * columns a WHERE, an ON or a probe's filter states, each a read's binding states (readConditions), each a derived
 * table's output with its core's target of its place, each a probe's delivered column with the column it reads, and each
 * a probe's key with its value.
 */
export const equatedIn = (statement: SqlStatement): ((x: string, y: string) => boolean) => {
	const parent = new Map<string, string>()
	const find = (x: string): string => {
		const up = parent.get(x)
		return up === undefined ? x : find(up)
	}
	const union = (x: string, y: string): void => {
		const [a, b] = [find(x), find(y)]
		if (a !== b) {
			parent.set(a, b)
		}
	}
	const equate = (x: Expr, y: Expr): void => {
		const [a, b] = [named(x), named(y)]
		if (a !== undefined && b !== undefined) {
			union(a, b)
		}
	}
	const equality = (e: Expr): void => {
		if (e.kind === "binary" && e.op === "=") {
			equate(e.left, e.right)
		}
	}
	transformStatement(statement, {
		...identityHooks,
		expr: (e) => {
			equality(e)
			return e
		},
		core: (c) => {
			for (const source of sourcesOf(c.from)) {
				for (const condition of readConditions(source)) {
					equality(condition)
				}
				if (source.kind === "derived" && source.query.body.kind === "core") {
					const targets = source.query.body.targets
					for (const [at, name] of selectColumns(source.query).entries()) {
						const t = targets[at]
						if (t !== undefined) {
							equate(col(source.alias, name), t.expr)
						}
					}
				}
				if (source.kind === "probe") {
					for (const by of source.by.columns) {
						equate(probedKeyAt(source.inner, by.key), by.value)
					}
					for (const filter of source.filter) {
						equality(filter)
					}
					for (const delivered of source.columns) {
						union(`${source.alias}.${delivered.as}`, `${source.inner}.${delivered.read}`)
					}
				}
			}
			return c
		}
	})
	return (x, y) => find(x) === find(y)
}
