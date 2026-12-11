/**
 * What headed-unmoved.test.ts reads: its box of WHERE clauses over a read of a delta beside a stored table, none of
 * whose conjuncts reads the delta, and what headed (physical/ddl/deltas.ts) makes of each.
 */

import { defined, nonEmpty } from "@bjornpagen/testing/assert"
import type { Gen } from "@bjornpagen/testing/gen"
import { element } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { identity } from "#compiler/core/identity.ts"
import { DeltaSelections, headed } from "#compiler/physical/ddl/deltas.ts"
import { int4 } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import type { Expr, OperandSelect } from "#compiler/sql/ast.ts"
import {
	and,
	col,
	core,
	cteRefAs,
	eq,
	lit,
	operandSelect,
	or,
	table,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { atDeclaredName, installationOf, parsedSchemaName } from "#test/support/kernel/naming.ts"

/** T, whose delta the statement reads, and S, the stored table beside it every conjunct reads. */
const T = relation("T", { k: int4, v: int4 }, ["k"])
const S = relation("S", { k: int4, v: int4 }, ["k"])
const Headed = schema("headed_unmoved", [T, S], [])

/** The delta of T's added rows as the judge's statements read it: its CTE's name, and the read of it. */
const deltaName = "__delta_news_t"

/** T as the checked schema holds it, the relation the read delta is of. */
const relationT = defined(
	installationOf(Headed, atDeclaredName).checked.relations.get("T"),
	"T, an ordinary relation"
)

/** The selections of the one delta a statement reads, T's added side; a selection's name is its identity's text. */
const selections = (): DeltaSelections =>
	new DeltaSelections(
		{ languageOf: () => undefined, name: () => "__selection" },
		[
			{
				relation: relationT,
				side: "added",
				delta: {
					ident: identity.ruleDelta(
						identity.schema(parsedSchemaName("headed_unmoved")),
						"T",
						"news",
						"k v"
					),
					name: deltaName,
					order: "T\u0000news",
					columns: [
						{ name: "k", type: types.integer, collation: "default" },
						{ name: "v", type: types.integer, collation: "default" }
					],
					row: [
						{ name: "k", type: types.integer, collation: "default" },
						{ name: "v", type: types.integer, collation: "default" }
					]
				}
			}
		],
		new Set()
	)

/**
 * A WHERE of conjuncts over S alone, `r2`, none of which reads the delta `r1`: a conjunct, an OR, or a nested AND, the
 * shape headed would flatten, each an equality of one of S's columns to a constant.
 */
export type Where =
	| { readonly kind: "conjunct"; readonly column: "k" | "v" }
	| { readonly kind: "or"; readonly left: Where; readonly right: Where }
	| { readonly kind: "and"; readonly left: Where; readonly right: Where }

/** The WHERE clauses of the box: every shape of two levels over S's two columns, a nested AND among them. */
const leaves: ReadonlyArray<Where> = [
	{ kind: "conjunct", column: "k" },
	{ kind: "conjunct", column: "v" }
]
const pairs = (kind: "and" | "or"): ReadonlyArray<Where> =>
	Arr.flatMap(leaves, (left) => Arr.map(leaves, (right) => ({ kind, left, right })))
const twoLevels: ReadonlyArray<Where> = [...leaves, ...pairs("and"), ...pairs("or")]
const wheres: ReadonlyArray<Where> = [
	...twoLevels,
	...Arr.flatMap(twoLevels, (left) =>
		Arr.flatMap(twoLevels, (right) => [
			{ kind: "and", left, right } as const,
			{ kind: "or", left, right } as const
		])
	)
]

export const whereGen: Gen<Where> = (s) =>
	s.draw(element(nonEmpty(wheres, "the box holds a WHERE")))

/** Whether `w` holds an AND inside an AND, the shape a rebuilt WHERE would flatten. */
export const nestsAnd = (w: Where): boolean =>
	w.kind === "and" &&
	(w.left.kind === "and" || w.right.kind === "and" || nestsAnd(w.left) || nestsAnd(w.right))

/** `w` as the expression it is, each AND and OR of two operands as it is built, never flattened. */
const exprOf = (w: Where): Expr => {
	switch (w.kind) {
		case "conjunct":
			return eq(col("r2", w.column), lit.int(1, types.integer))
		case "or":
			return or([exprOf(w.left), exprOf(w.right)])
		case "and":
			return and([exprOf(w.left), exprOf(w.right)])
	}
}

/** SELECT r1.c1 FROM <T's delta> AS r1, <S> AS r2 WHERE <w>: a read of the delta no conjunct of `w` reads. */
const statementOf = (w: Where): OperandSelect =>
	operandSelect(
		core(
			[targetAs(col("r1", "c1"), "c1")],
			[cteRefAs(deltaName, "r1"), table("headed_unmoved", "s", "r2")],
			[exprOf(w)]
		)
	)

/** The WHERE of a statement's one core, its conjuncts; none where its body is no core. */
const whereOf = (statement: OperandSelect): ReadonlyArray<Expr> =>
	statement.body.kind === "core" ? statement.body.where : []

/** The WHERE `w` makes, and the WHERE headed's statement over it holds. */
export const wheresOf = (
	w: Where
): { readonly written: ReadonlyArray<Expr>; readonly headed: ReadonlyArray<Expr> } => {
	const statement = statementOf(w)
	return { written: whereOf(statement), headed: whereOf(headed(statement, selections())) }
}
