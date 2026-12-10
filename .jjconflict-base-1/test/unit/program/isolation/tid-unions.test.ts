/**
 * A read at `ctid = <a UNION's column>`, every arm of which carries the ctid of a read of the same table, reads one of
 * those arms' rows or none, so it binds each field an arm's read binds to a UNION of each arm's binding of it, the
 * least the call holds of it at that read, else that field of the row the read finds (ReadBinding `stored`, at the
 * read's place), one arm's binding where they hold one (program/isolation/extract.ts identifiedBy, identifiedFields); a
 * field its own column binds too, to the least the call holds of the two, else to both (a class), which it equals both
 * (fields, equalValues); and a read at its ctid binds
 * each field of its row to what the call holds of it, by that row's own columns and the row its ctid names alike, else
 * to that row's field (termOf, identifiedFields). A family's re-place (write/family/keyset.ts) deletes, by ctid, the
 * rows a GROUP BY over a UNION ALL of its deleted and its inserted groups' reads keeps, and reads its later levels at
 * such rows' ctids: before, a ctid only named one read's row, so generated-pk's stratum, which re-places Doc, TreeNode,
 * Line and Note so, bound none of their keys, and its every call was refused BorrowRefused at the unit Bundle, its
 * package unbound (census B1); and a field one arm's read held no binding of bound nothing, the read's own column's
 * binding standing alone, so replace-cost's re-place of Place, whose inserted groups' arm reads the Places of the
 * assembly's other bodies, read its closure's Places at none of the Body's `doc` and was refused BorrowRefused at Body
 * (census, lane RED-A2).
 *
 * The box: WITH u AS (<arms> | SELECT y.t FROM (<arms>) AS y GROUP BY y.t), the arms SELECT a.ctid AS t FROM app.w AS a
 * WHERE a.c_id = $1 [AND a.c_a = $2] [UNION ALL SELECT b.ctid AS t FROM app.w | app.r AS b [WHERE b.c_id = $2 | b.c_id
 * = $1 | b.c_a = $2]], then DELETE FROM app.w AS d USING u AS x [, app.r AS q] WHERE d.ctid = x.t [AND d.c_id =
 * q.c_id], or a CTE v AS (SELECT d.ctid AS t FROM app.w AS d, u AS x [, app.r AS q] WHERE d.ctid = x.t [AND d.c_id =
 * q.c_id]) and DELETE FROM app.w AS e USING v AS x WHERE e.ctid = x.t: 2 x 6 x 2 x 2 x 2 = 96 cases.
 *
 * Oracle: a model: d binds each field a's or b's read of app.w binds to the UNION of each one's binding of it, its
 * parameter where it binds it, else the field of its row at its place in u (`read use 0 <arm>.<field>`), and, joined to
 * R, its `id` to that UNION where the call holds it, else to the class of R's row's (`read 1.id`) and that UNION, both
 * of which it equals; none
 * of the arms' where b reads app.r, whose ctid names no row of W. e binds each field d binds to d's binding where that
 * is the call's, a parameter or a UNION of parameters, else to d's row's field (`read use 0 0.<field>`).
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order } from "effect"
import {
	armsOf,
	bindingText,
	type FieldBinding,
	type ReadBinding
} from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { CteBody, Delete, Expr, FromItem, OperandCore } from "#compiler/sql/ast.ts"
import {
	and,
	col,
	core,
	cte,
	cteRefAs,
	derived,
	eq,
	grouped,
	objectName,
	operandSelect,
	operandUnionAll,
	param,
	select,
	table,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

type First = "at c_id = $1" | "at c_id = $1 and c_a = $2"
type Second =
	| "none"
	| "W at c_id = $2"
	| "W at c_id = $1"
	| "W at c_a = $2"
	| "W at every row"
	| "R at c_id = $2"
type Shape = "the arms" | "a GROUP BY over the arms"
type Reader = "directly" | "through a read at its ctid"
type Joined = "alone" | "joined to R at c_id"

interface Case {
	readonly first: First
	readonly second: Second
	readonly shape: Shape
	readonly reader: Reader
	readonly joined: Joined
}

const at = (alias: string, column: string, slot: number): Expr =>
	eq(col(alias, column), param(slot, types.integer))

const firstArm = (c: Case): OperandCore =>
	core(
		[targetAs(col("a", "ctid"), "t")],
		[table("app", "w", "a")],
		[c.first === "at c_id = $1" ? at("a", "c_id", 1) : and([at("a", "c_id", 1), at("a", "c_a", 2)])]
	)

const secondArm = (second: Exclude<Second, "none">): OperandCore =>
	core(
		[targetAs(col("b", "ctid"), "t")],
		[table("app", second === "R at c_id = $2" ? "r" : "w", "b")],
		second === "W at c_id = $2" || second === "R at c_id = $2"
			? [at("b", "c_id", 2)]
			: second === "W at c_id = $1"
				? [at("b", "c_id", 1)]
				: second === "W at c_a = $2"
					? [at("b", "c_a", 2)]
					: []
	)

const unionOf = (c: Case): CteBody => {
	const arms = operandSelect(
		operandUnionAll(c.second === "none" ? [firstArm(c)] : [firstArm(c), secondArm(c.second)])
	)
	return c.shape === "the arms"
		? arms
		: select(
				grouped(core([targetAs(col("y", "t"), "t")], [derived(arms, "y", false)], []), [
					col("y", "t")
				])
			)
}

/** <alias>.ctid = x.t, and, joined to R, <alias>.c_id = q.c_id */
const atTheRow = (c: Case, alias: string): Expr =>
	c.joined === "alone"
		? eq(col(alias, "ctid"), col("x", "t"))
		: and([eq(col(alias, "ctid"), col("x", "t")), eq(col(alias, "c_id"), col("q", "c_id"))])

/** The sources a read at u's ctid joins beside u: app.r AS q, joined to R. */
const joinedTo = (c: Case): ReadonlyArray<FromItem> =>
	c.joined === "alone" ? [] : [table("app", "r", "q")]

const statementOf = (c: Case): Delete =>
	c.reader === "directly"
		? {
				kind: "delete",
				with: { kind: "ctes", recursive: false, ctes: [cte("u", unionOf(c))] },
				table: objectName("app", "w"),
				alias: "d",
				using: [cteRefAs("u", "x"), ...joinedTo(c)],
				where: [atTheRow(c, "d")],
				returning: []
			}
		: {
				kind: "delete",
				with: {
					kind: "ctes",
					recursive: false,
					ctes: [
						cte("u", unionOf(c)),
						cte(
							"v",
							operandSelect(
								core(
									[targetAs(col("d", "ctid"), "t")],
									[table("app", "w", "d"), cteRefAs("u", "x"), ...joinedTo(c)],
									[atTheRow(c, "d")]
								)
							)
						)
					]
				},
				table: objectName("app", "w"),
				alias: "e",
				using: [cteRefAs("v", "x")],
				where: [eq(col("e", "ctid"), col("x", "t"))],
				returning: []
			}

const p = (n: number): ReadBinding => ({ kind: "param", name: `p${n}` })

/** What each arm's read binds, field to placeholder: no arm a DELETE of W names where b reads app.r. */
const armBindings = (c: Case): ReadonlyArray<ReadonlyMap<string, number>> => {
	const a = new Map(
		c.first === "at c_id = $1" ? [["id", 1] as const] : [["id", 1] as const, ["a", 2] as const]
	)
	switch (c.second) {
		case "none":
			return [a]
		case "W at c_id = $2":
			return [a, new Map([["id", 2]])]
		case "W at c_id = $1":
			return [a, new Map([["id", 1]])]
		case "W at c_a = $2":
			return [a, new Map([["a", 2]])]
		case "W at every row":
			return [a, new Map()]
		case "R at c_id = $2":
			return []
	}
}

/** The field `field` of the row the read at `read` finds, in the body its reader reaches through its uses `uses`. */
const rowField = (uses: ReadonlyArray<number>, read: number, field: string): ReadBinding => ({
	kind: "stored",
	at: { uses, read, field }
})

/**
 * Bindings of one value: each once, in their texts' order, as the arms of a UNION's column, the one itself where there
 * is one (ReadBinding `union`); which UNION's rows they stand at aside, which its text does not name.
 */
const anyOf = (each: Arr.NonEmptyReadonlyArray<ReadBinding>): ReadBinding => {
	const sorted = Arr.sort(
		Arr.dedupeWith(each, (x, y) => bindingText(x) === bindingText(y)),
		Order.mapInput(Order.String, bindingText)
	)
	const arms = armsOf(sorted)
	return arms === undefined
		? Arr.headNonEmpty(sorted)
		: { kind: "union", rows: { uses: [], union: 0 }, arms }
}

/** The model's bindings of d, at u's ctid, by field: each arm's, a UNION of theirs, joined to R its `id` R's row's else. */
const dBindings = (c: Case): ReadonlyMap<string, ReadBinding> => {
	const arms = armBindings(c)
	const ofArms = Arr.isReadonlyArrayNonEmpty(arms)
		? Arr.map(
				Arr.sort(Arr.dedupe(Arr.flatMap(arms, (m) => [...m.keys()])), Order.String),
				(field) =>
					[
						field,
						anyOf(
							Arr.map(arms, (m, i) => {
								const slot = m.get(field)
								return slot === undefined ? rowField([0], i, field) : p(slot)
							})
						)
					] as const
			)
		: []
	const own = rowField([], 1, "id")
	return new Map(
		c.joined === "alone"
			? ofArms
			: Arr.some(ofArms, ([field]) => field === "id")
				? Arr.map(ofArms, ([field, by]) => [field, field === "id" ? besideR(own, by) : by] as const)
				: [...ofArms, ["id", own] as const]
	)
}

/** What d's `id`, joined to R, binds where the arms bind `by` and R's row's is `own`, both of which it equals: `by`
 * where the call holds it, else the class of the two, R's row's first, the read's own column before the row its ctid
 * names (extract.ts fields, equalValues). */
const besideR = (own: ReadBinding, by: ReadBinding): ReadBinding =>
	held(by) || own.kind !== "stored" || (by.kind !== "stored" && by.kind !== "union")
		? by
		: { kind: "class", members: [own, by] }

/** Whether the call holds a binding: a parameter, or a UNION of them. */
const held = (b: ReadBinding): boolean =>
	b.kind === "param" || (b.kind === "union" && Arr.every(b.arms, (arm) => arm.kind === "param"))

/** The model's bindings of the DELETE's read, by field and text, sorted by field. */
const expected = (c: Case): ReadonlyArray<string> =>
	Arr.map(
		Arr.sort(
			Arr.map([...dBindings(c)], ([field, by]) =>
				c.reader === "directly" || held(by)
					? ([field, by] as const)
					: ([field, rowField([0], 0, field)] as const)
			),
			Order.mapInput(Order.String, ([field]: readonly [string, ReadBinding]) => field)
		),
		([field, by]) => `${field} ${bindingText(by)}`
	)

export const aReadAtAUnionsCtidBindsWhatEveryArmsReadHolds = property.exhaust(
	finite((g) => ({
		first: g.draw(element(["at c_id = $1", "at c_id = $1 and c_a = $2"] as const)),
		second: g.draw(
			element([
				"none",
				"W at c_id = $2",
				"W at c_id = $1",
				"W at c_a = $2",
				"W at every row",
				"R at c_id = $2"
			] as const)
		),
		shape: g.draw(element(["the arms", "a GROUP BY over the arms"] as const)),
		reader: g.draw(element(["directly", "through a read at its ctid"] as const)),
		joined: g.draw(element(["alone", "joined to R at c_id"] as const))
	})),
	{
		box: "WITH u AS (SELECT a.ctid FROM app.w a [UNION ALL SELECT b.ctid FROM app.w | app.r b], as is | grouped) DELETE FROM app.w at u's ctid, directly | through a read of app.w at u's ctid, alone | joined to app.r at c_id",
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
					deleted.pipe(
						Option.match({ onNone: () => [], onSome: (r) => r.bound }),
						Arr.sortWith((b: FieldBinding) => b.field, Order.String),
						Arr.map((b) => `${b.field} ${bindingText(b.by)}`)
					),
					expected(c),
					`a ${c.first}, b ${c.second}, ${c.shape}, read ${c.reader}, ${c.joined}: the DELETE's read binds`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model: each field an arm's read binds, to the UNION of its placeholder or its row's field at each arm, before R's row's; through a read, the call's or that read's row's"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\tconst each = by.arms.flatMap((arm) => identifiedAt(body, rel, arm) ?? [])\n",
				replacement: "\t\tconst each: Array<Identified> = []\n",
				why: "A UNION's ctid names no read, as before: generated-pk's stratum binds none of Doc's keys and is refused at Bundle; the property fails at every case with a second arm."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\t\treturn arms === undefined || arms.length < by.arms.length\n\t\t\t? undefined\n\t\t\t: { kind: "union", rows: unionRowsOf(body, by.node, by.via), arms }\n',
				replacement:
					'\t\treturn arms === undefined\n\t\t\t? each[0]\n\t\t\t: { kind: "union", rows: unionRowsOf(body, by.node, by.via), arms }\n',
				why: "A UNION's ctid names its arms' reads of the table alone, the others dropped: a's key binds the DELETE, whose ctid may be the row of R's that b found; the property fails where b reads app.r."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\t.map((field) => ({ field, by: identifiedField(named, field) }))\n",
				replacement:
					'\t\t\t.flatMap((field) => {\n\t\t\t\tconst by = identifiedField(named, field)\n\t\t\t\treturn by.kind === "stored" || (by.kind === "union" && by.arms.some((arm) => arm.kind === "stored")) ? [] : [{ field, by }]\n\t\t\t})\n',
				why: "A field one arm's read holds no binding of binds nothing, as before: d binds no `id` where b reads every row or at c_a, R's row's where joined to it; the property fails there."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\t\t\t? { kind: "stored", at: { uses: place.uses, read: place.read, field } }\n',
				replacement: '\t\t\t? { kind: "stored", at: { uses: place.uses, read: 0, field } }\n',
				why: "A field one arm's read holds no binding of stands at the first read's row, whichever arm's it is: b's row's `id` is a's; the property fails where b reads every row or at c_a."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\t\t: [{ field, by: equalValues([by, ...namedAt(field)]) ?? by }]\n",
				replacement: "\t\t\t\t: [{ field, by }]\n",
				why: "A field a read's own column binds stands at that column's binding alone, the row its ctid names dropped: d, joined to R, binds `id` at R's row where b reads every row or at c_a, where the call holds a's; the property fails there, read directly."
			},

			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\t\t\t\t: { kind: "union", rows: i.rows, arms: i.arms.map(identifiedTerm) }\n',
				replacement: "\t\t\t\t: identifiedTerm(i.arms[0])\n",
				why: "A read at a UNION's ctid holds its first arm's binding alone: e, at the ctid of d's row, binds p1 where b's read binds p2; the property fails there, read through d."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\t\treturn { kind: "any", terms: [...own, ...named] }\n',
				replacement: '\t\treturn { kind: "any", terms: isNonEmpty(own) ? own : named }\n',
				why: "What the call holds of a field a read's own column binds is that column's alone, the row its ctid names dropped: d, joined to R, holds nothing of `id`, R's row's equal to its own, so e binds d's row's where the call holds a's p1; the property fails there, read through d."
			}
		]
	}
)
