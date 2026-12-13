/**
 * A column whose equality class holds no binding the call holds by itself but two or more values no binding of the call
 * names, stored rows' fields and UNIONs' columns an arm of which is one, is bound to every one of them, in the order the
 * class holds them, its anchor first (analysis/isolation/facts.ts equalValues and ReadBinding `class`): each
 * holds the column's one value, and no one of them dominates another, so the borrow rules reach each and take whichever
 * they can prove.
 *
 * Before, a class was bound to the least of its members' bindings other than a stored field by kind and then by text
 * (leastBinding), so a UNION's column with a stored arm outranked and dropped every stored field of its class, and of two
 * such UNIONs the one whose text sorts first won: which value a read was keyed by turned on the names of its
 * placeholders. The extract property's red at rotating seed 0xa3ef393c, case 455 (kept there), bound a read of W to the
 * UNION alone where the specification anchors it at a stacked read's field.
 *
 * Box 1: SELECT 1 FROM app.w AS d, app.w AS s, (SELECT 1 UNION SELECT r.c_a FROM app.r AS r WHERE r.c_id = $1) AS e
 * WHERE <s.c_b = e.v>, <d.c_id = e.v> in either order AND d.c_a = 3: d's id and s's b each a class of the other's field
 * and the UNION, anchored at the one the first equality names: 2 cases.
 *
 * Box 2: SELECT 1 FROM app.w AS w, (SELECT $1 UNION SELECT r.c_a FROM app.r AS r WHERE r.c_b = $1) AS e, the same over
 * app.s and $2 AS f, WHERE <w.c_a = e.y>, <w.c_a = f.y> in either order, the placeholders named a and b or b and a: w's
 * a a class of both UNIONs, anchored at the first equality's, whatever their names: 4 cases.
 *
 * Oracle: a model: each class's members are its values in the order the equalities first name them, texts as
 * facts.ts bindingText spells them.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { bindingText, type ReadFact } from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { Expr, FromItem, SqlStatement } from "#compiler/sql/ast.ts"
import {
	col,
	core,
	derived,
	eq,
	operandSelect,
	param,
	proved,
	select,
	setOp,
	table,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

const literal = (value: bigint): Expr => ({
	kind: "literal",
	value: { kind: "int", value },
	type: types.integer
})

/** A UNION of `first`'s row and the c_a of each row of `rel` its condition `on` finds, as a derived table `alias`(v). */
const unionOf = (alias: string, column: string, first: Expr, rel: "r" | "s", on: Expr): FromItem =>
	derived(
		operandSelect(
			setOp("UNION", [
				core([targetAs(first, column)], [], []),
				core([targetAs(col(rel, "c_a"), column)], [table("app", rel, rel)], [on])
			])
		),
		alias,
		false
	)

/** Box 1's statement, s's equality first where `sFirst`. */
const storedBesideUnion = (sFirst: boolean): SqlStatement => {
	const toS = eq(col("s", "c_b"), col("e", "v"))
	const toD = eq(col("d", "c_id"), col("e", "v"))
	return select(
		proved(
			"keyed",
			core(
				[targetAs(literal(1n), "z")],
				[
					table("app", "w", "d"),
					table("app", "w", "s"),
					unionOf("e", "v", literal(1n), "r", eq(col("r", "c_id"), param(1, types.integer)))
				],
				[...(sFirst ? [toS, toD] : [toD, toS]), eq(col("d", "c_a"), literal(3n))]
			)
		)
	)
}

/** Box 2's statement, e's equality first where `eFirst`. */
const twoUnions = (eFirst: boolean): SqlStatement => {
	const toE = eq(col("w", "c_a"), col("e", "y"))
	const toF = eq(col("w", "c_a"), col("f", "y"))
	return select(
		proved(
			"keyed",
			core(
				[targetAs(literal(1n), "z")],
				[
					table("app", "w", "w"),
					unionOf(
						"e",
						"y",
						param(1, types.integer),
						"r",
						eq(col("r", "c_b"), param(1, types.integer))
					),
					unionOf(
						"f",
						"y",
						param(2, types.integer),
						"s",
						eq(col("s", "c_b"), param(2, types.integer))
					)
				],
				eFirst ? [toE, toF] : [toF, toE]
			)
		)
	)
}

/** The texts of the members of the class the read `at` of a statement's facts binds `field` to; none where it binds
 * none or binds it to no class. */
const membersAt = (
	reads: ReadonlyArray<ReadFact>,
	at: number,
	field: string
): ReadonlyArray<string> | undefined =>
	Option.fromUndefinedOr(reads[at]).pipe(
		Option.flatMap((r) => Arr.findFirst(r.bound, (b) => b.field === field)),
		Option.flatMap((b) =>
			b.by.kind === "class" ? Option.some(Arr.map(b.by.members, bindingText)) : Option.none()
		),
		Option.getOrUndefined
	)

const UNION_1 = "union [constant 1, read 2.a]"

const factsOf = (statement: SqlStatement, names: ReadonlyArray<string>) =>
	memberFacts("member", [statement], NAMES, (_s, n) => ({
		kind: "param",
		name: names[n - 1] ?? `p${n}`
	}))

export const aClassOfAStoredFieldAndAUnionWithAStoredArmIsBoundToBothAnchorFirst = property.exhaust(
	finite(boolean),
	{
		box: "SELECT 1 FROM app.w d, app.w s, (SELECT 1 UNION SELECT r.c_a FROM app.r r WHERE r.c_id = $1) e WHERE s.c_b = e.v, d.c_id = e.v (either order) AND d.c_a = 3",
		needs: {},
		situations: [],
		check: () => (sFirst: boolean) =>
			Effect.sync(() => {
				const { reads } = Arr.headNonEmpty(factsOf(storedBesideUnion(sFirst), []).statements)
				assert.deepEqual(
					membersAt(reads, 0, "id"),
					sFirst ? ["read 1.b", UNION_1] : [UNION_1, "read 1.b"],
					`${sFirst ? "s first" : "d first"}: d's id is s's b and the UNION, the first equality's first`
				)
				assert.deepEqual(
					membersAt(reads, 1, "b"),
					sFirst ? [UNION_1, "read 0.id"] : ["read 0.id", UNION_1],
					`${sFirst ? "s first" : "d first"}: s's b is the UNION and d's id, the first equality's first`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model: each class's members in the order the equalities first name them"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/facts.ts",
				original: '\t\t\t: { kind: "class", members: [one, two, ...more] }\n',
				replacement: "\t\t\t: one\n",
				why: "A class is bound to its first member alone: d's id is s's b or the UNION, never both, so a rule that can prove only the other finds nothing; the property fails at both orders."
			}
		]
	}
)

export const aClassOfTwoUnionsWithStoredArmsIsBoundToBothWhateverTheirPlaceholdersNames =
	property.exhaust(
		finite((source): readonly [boolean, boolean] => [boolean(source), boolean(source)]),
		{
			box: "SELECT 1 FROM app.w w, ($1 UNION r.c_a WHERE r.c_b = $1) e, ($2 UNION s.c_a WHERE s.c_b = $2) f WHERE w.c_a = e.y, w.c_a = f.y (either order), $1 and $2 named a and b or b and a",
			needs: {},
			situations: [],
			check:
				() =>
				([eFirst, swapped]: readonly [boolean, boolean]) =>
					Effect.sync(() => {
						const [one, two] = swapped ? ["b", "a"] : ["a", "b"]
						const { reads } = Arr.headNonEmpty(factsOf(twoUnions(eFirst), [one, two]).statements)
						const e = `union [:${one}, read 1.a]`
						const f = `union [:${two}, read 2.a]`
						assert.deepEqual(
							membersAt(reads, 0, "a"),
							eFirst ? [e, f] : [f, e],
							`${eFirst ? "e first" : "f first"}, $1 named ${one}: w's a is both UNIONs, the first equality's first`
						)
					}),
			oracle: {
				kind: "second-implementation",
				name: "a model: the class's UNIONs in the order the equalities name them, whatever the placeholders' names"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/analysis/isolation/facts.ts",
					original: "\tconst held = leastBinding(bindings.filter(heldByCall))\n",
					replacement:
						'\tconst held = leastBinding(bindings.filter((b) => b.kind === "union" || heldByCall(b)))\n',
					why: "A UNION's column ranks with what the call holds, as before: of the two UNIONs the one whose text sorts first wins and the other is dropped, which UNION turning on the placeholders' names; the property fails at every case."
				}
			]
		}
	)
