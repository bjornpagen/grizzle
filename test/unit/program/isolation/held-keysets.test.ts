/**
 * A GROUP BY over a UNION ALL of keysets, each tagged by its place, whose HAVING keeps a key every keyset of `all`
 * holds and no keyset of `none` holds (write/family/keyset.ts `tagged`, `allAndNone`: `bool_or(tag = i)` of each of
 * `all`, NOT of each of `none`), keeps only keys some row of each `all` keyset holds, so its key carries what one of
 * those keysets carries there, one the call holds before a stored row's, never what a `none` keyset alone carries,
 * which no key it keeps is (program/isolation/extract.ts #heldNames, #yielding, heldLiterals, otherLiteral). Before,
 * the key carried a UNION of every keyset's binding, `none`'s with them, so a re-place whose deleted groups' keyset is
 * the call's and whose `none` keyset reads the stored rows bound its key to none of the call's values: replace-cost's
 * replace bound neither Doc's `doc` nor Asm's `a` and was refused BorrowRefused at Body and Assembly, and whole's step
 * neither Inst's `t` nor Asm's `a` (census, lane RED-A2).
 *
 * The box: WITH k0 AS (SELECT w0.c_id FROM app.w AS w0 [WHERE w0.c_id = $1 | $2]), k1 AS (...), [k2 AS (...),] ks AS
 * (SELECT u.key FROM (SELECT t0.c_id, 0 FROM k0 AS t0 UNION ALL SELECT t1.c_id, 1 FROM k1 AS t1 [UNION ALL ...]) AS
 * u(key, tag) GROUP BY u.key HAVING bool_or(u.tag = 0) [AND bool_or(u.tag = 1)] [AND NOT bool_or(u.tag = n)]) DELETE
 * FROM app.w AS d USING ks AS x WHERE d.c_id = x.key, each `u.tag = i` written either way round: (3² + 3² + 3³) x 2 =
 * 90 cases.
 *
 * Oracle: a model: d binds `id` to the placeholder of the first keyset of `all` that reads W at one, else to the field
 * of the row the first keyset's read finds.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order } from "effect"
import {
	bindingText,
	type FieldBinding,
	type ReadBinding
} from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { Cte, Delete, Expr, OperandCore } from "#compiler/sql/ast.ts"
import {
	and,
	call,
	col,
	core,
	cte,
	cteRefAs,
	derived,
	eq,
	grouped,
	lit,
	not,
	objectName,
	operandSelect,
	operandUnionAll,
	param,
	select,
	table,
	target,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { namedQuery } from "#compiler/sql/naming.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

type Keyset = "W at c_id = $1" | "W at c_id = $2" | "W at every row"
type Side = "u.tag = i" | "i = u.tag"

interface Case {
	readonly all: Arr.NonEmptyReadonlyArray<Keyset>
	readonly none: ReadonlyArray<Keyset>
	readonly side: Side
}

const KEYSETS: Arr.NonEmptyReadonlyArray<Keyset> = [
	"W at c_id = $1",
	"W at c_id = $2",
	"W at every row"
]

/** The placeholder a keyset reads W at, if one. */
const slotOf = (k: Keyset): Option.Option<number> =>
	k === "W at c_id = $1" ? Option.some(1) : k === "W at c_id = $2" ? Option.some(2) : Option.none()

/** k<i> AS (SELECT w<i>.c_id FROM app.w AS w<i> [WHERE w<i>.c_id = $n]) */
const keysetOf = (k: Keyset, i: number): Cte =>
	cte(
		`k${i}`,
		operandSelect(
			core(
				[targetAs(col(`w${i}`, "c_id"), "c_id")],
				[table("app", "w", `w${i}`)],
				Option.match(slotOf(k), {
					onNone: () => undefined,
					onSome: (slot) => eq(col(`w${i}`, "c_id"), param(slot, types.integer))
				})
			)
		)
	)

/** SELECT t<i>.c_id, <i> FROM k<i> AS t<i> */
const taggedArm = (i: number): OperandCore =>
	core(
		[target(col(`t${i}`, "c_id")), target(lit.int(i, types.integer))],
		[cteRefAs(`k${i}`, `t${i}`)],
		undefined
	)

/** bool_or(u.tag = <i>), written as the case writes it */
const holds = (c: Case, i: number): Expr =>
	call("bool_or", [
		c.side === "u.tag = i"
			? eq(col("u", "tag"), lit.int(i, types.integer))
			: eq(lit.int(i, types.integer), col("u", "tag"))
	])

/** ks AS (SELECT u.key FROM (<tagged arms>) AS u(key, tag) GROUP BY u.key HAVING <all held, none held>) */
const keptOf = (c: Case): Cte => {
	const [first, ...rest] = [...c.all, ...c.none].map((_, i) => taggedArm(i))
	return cte(
		"ks",
		select({
			...grouped(
				core(
					[targetAs(col("u", "key"), "key")],
					[
						derived(
							namedQuery(operandSelect(operandUnionAll([first, ...rest])), ["key", "tag"]),
							"u",
							false
						)
					],
					undefined
				),
				[col("u", "key")]
			),
			having: and([
				...Arr.map(c.all, (_, i) => holds(c, i)),
				...Arr.map(c.none, (_, j) => not(holds(c, c.all.length + j)))
			])
		})
	)
}

const statementOf = (c: Case): Delete => ({
	kind: "delete",
	with: {
		recursive: false,
		ctes: [...Arr.map([...c.all, ...c.none], keysetOf), keptOf(c)]
	},
	table: objectName("app", "w"),
	alias: "d",
	using: [cteRefAs("ks", "x")],
	where: eq(col("d", "c_id"), col("x", "key")),
	returning: []
})

/** The model's binding of d's `id`: the first placeholder of a keyset of `all`, else the first keyset's row's `id`. */
const expected = (c: Case): ReadonlyArray<string> => {
	const by: ReadBinding = Option.match(
		Arr.findFirst(c.all, (k) => Option.isSome(slotOf(k))),
		{
			onNone: () => ({ kind: "stored", at: [{ uses: [0, 0], read: 0, field: "id" }] }),
			onSome: (k) => ({ kind: "param", name: `p${Option.getOrThrow(slotOf(k))}` })
		}
	)
	return [`id ${bindingText(by)}`]
}

export const aKeysetsHavingCarriesWhatAKeptKeysetCarries = property.exhaust(
	finite((g) => {
		const roles = g.draw(
			element(["all of one, none of one", "all of two", "all of two, none of one"] as const)
		)
		const first = g.draw(element(KEYSETS))
		const second = g.draw(element(KEYSETS))
		const side = g.draw(element(["u.tag = i", "i = u.tag"] as const))
		switch (roles) {
			case "all of one, none of one":
				return { all: [first], none: [second], side }
			case "all of two":
				return { all: [first, second], none: [], side }
			case "all of two, none of one":
				return { all: [first, second], none: [g.draw(element(KEYSETS))], side }
		}
	}),
	{
		box: "WITH k0, k1[, k2] AS (SELECT c_id FROM app.w [WHERE c_id = $1 | $2]), ks AS (SELECT u.key FROM (UNION ALL of each k<i>'s c_id tagged <i>) AS u(key, tag) GROUP BY u.key HAVING bool_or of each of all's tags [AND NOT bool_or of none's]) DELETE FROM app.w at ks's key",
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const facts = memberFacts("member", [statementOf(c)], NAMES, (_s, n) => ({
					kind: "param",
					name: `p${n}`
				}))
				const deleted = Arr.findFirst(
					Arr.headNonEmpty(facts.statements).reads,
					(r) => r.relation === "W"
				)
				assert.deepEqual<ReadonlyArray<string>>(
					Arr.map(
						Arr.sort(
							Option.match(deleted, { onNone: () => [], onSome: (r) => r.group?.bound ?? [] }),
							Order.mapInput(Order.String, (b: FieldBinding) => b.field)
						),
						(b) => `${b.field} ${bindingText(b.by)}`
					),
					expected(c),
					`all ${Arr.join(c.all, ", ")}; none ${Arr.join(c.none, ", ")}; ${c.side}: the DELETE's read binds`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model: d's `id` at the first placeholder an `all` keyset reads W at, else the first keyset's row's"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\t\tconst named = this.#heldNames(body.having, sources, ctes, scope)\n",
				replacement: "\t\t\t\tconst named = namedAfter(sources, ctes, this, scope)\n",
				why: "The kept key carries a UNION of every keyset's binding, `none`'s too, as before: replace-cost's replace binds no `doc` of Doc and is refused at Body; the property fails where a keyset reads every row or two read W at different placeholders."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\t\t(arm) => !otherLiteral(armTarget(arm, at), held.literal)\n",
				replacement: "\t\t\t\t(arm) => arm !== undefined\n",
				why: "A held tag's rows are every arm's, the arms tagged another literal too: the kept key carries the UNION of every keyset's binding again; the property fails where the keysets' bindings differ."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\t\t\t\tconst by = anyHeld(views.map((v) => v.get(column)))\n",
				replacement: "\t\t\t\t\t\tconst by = views.at(-1)?.get(column)\n",
				why: "Of two held tags the kept key carries the last one's keyset's binding, a stored row's where the first's is the call's: the property fails where all's first keyset reads W at a placeholder and its second at every row."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\treturn [...held(arg.left, arg.right), ...held(arg.right, arg.left)]\n",
				replacement: "\t\treturn held(arg.left, arg.right)\n",
				why: "A HAVING that writes `<i> = u.tag` holds no literal, so its key carries every keyset's UNION: the property fails there, where the keysets' bindings differ."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\tconjunctsOf(having).flatMap((c) => {\n",
				replacement:
					'\tconjunctsOf(having).map((c) => (c.kind === "not" ? c.expr : c)).flatMap((c) => {\n',
				why: "A NOT bool_or(u.tag = <i>) holds its literal too, so the kept key carries a `none` keyset's binding, a key the HAVING keeps none of: the property fails where none's keyset reads W at a placeholder all's first does not."
			}
		]
	}
)
