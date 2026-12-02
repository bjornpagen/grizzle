/**
 * A read at `ctid = <a UNION's column>`, every arm of which carries the ctid of a read of the same table, reads one of
 * those arms' rows or none, so it binds each field every arm's read holds a binding of to a UNION of theirs, one arm's
 * binding where they hold one (program/isolation/extract.ts identifiedBy, identifiedFields), and a read at its ctid
 * binds the same (termOf). A family's re-place (write/family/keyset.ts) deletes, by ctid, the rows a GROUP BY over a
 * UNION ALL of its deleted and its inserted groups' reads keeps, and reads its later levels at such rows' ctids: before,
 * a ctid only named one read's row, so generated-pk's stratum, which re-places Doc, TreeNode, Line and Note so, bound
 * none of their keys, and its every call was refused BorrowRefused at the unit Bundle, its package unbound (census B1).
 *
 * The box: WITH u AS (<arms> | SELECT y.t FROM (<arms>) AS y GROUP BY y.t), the arms SELECT a.ctid AS t FROM app.w AS a
 * WHERE a.c_id = $1 [AND a.c_a = $2] [UNION ALL SELECT b.ctid AS t FROM app.w | app.r AS b [WHERE b.c_id = $2 | b.c_id
 * = $1 | b.c_a = $2]], then DELETE FROM app.w AS d USING u AS x WHERE d.ctid = x.t, or a CTE v AS (SELECT d.ctid AS t
 * FROM app.w AS d, u AS x WHERE d.ctid = x.t) and DELETE FROM app.w AS e USING v AS x WHERE e.ctid = x.t: 2 x 6 x 2 x 2
 * = 48 cases.
 *
 * Oracle: a model: the DELETE's read binds each field both a's and b's reads bind, a's alone where there is no b, to
 * the UNION of their parameters, the one parameter where both are it; nothing where b reads app.r, whose ctid names no
 * row of W.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order } from "effect"
import { bindingText, type ReadBinding } from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { CteBody, Delete, Expr, OperandCore } from "#compiler/sql/ast.ts"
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

interface Case {
	readonly first: First
	readonly second: Second
	readonly shape: Shape
	readonly reader: Reader
}

const at = (alias: string, column: string, slot: number): Expr =>
	eq(col(alias, column), param(slot, types.integer))

const firstArm = (c: Case): OperandCore =>
	core(
		[targetAs(col("a", "ctid"), "t")],
		[table("app", "w", "a")],
		c.first === "at c_id = $1" ? at("a", "c_id", 1) : and([at("a", "c_id", 1), at("a", "c_a", 2)])
	)

const secondArm = (second: Exclude<Second, "none">): OperandCore =>
	core(
		[targetAs(col("b", "ctid"), "t")],
		[table("app", second === "R at c_id = $2" ? "r" : "w", "b")],
		second === "W at c_id = $2" || second === "R at c_id = $2"
			? at("b", "c_id", 2)
			: second === "W at c_id = $1"
				? at("b", "c_id", 1)
				: second === "W at c_a = $2"
					? at("b", "c_a", 2)
					: undefined
	)

const unionOf = (c: Case): CteBody => {
	const arms = operandSelect(
		operandUnionAll(c.second === "none" ? [firstArm(c)] : [firstArm(c), secondArm(c.second)])
	)
	return c.shape === "the arms"
		? arms
		: select(
				grouped(core([targetAs(col("y", "t"), "t")], [derived(arms, "y", false)], undefined), [
					col("y", "t")
				])
			)
}

/** DELETE FROM app.w AS <alias> USING <source> AS x WHERE <alias>.ctid = x.t */
const deleting = (alias: string, source: string): Delete => ({
	kind: "delete",
	with: undefined,
	table: objectName("app", "w"),
	alias,
	using: [cteRefAs(source, "x")],
	where: eq(col(alias, "ctid"), col("x", "t")),
	returning: []
})

const statementOf = (c: Case): Delete =>
	c.reader === "directly"
		? { ...deleting("d", "u"), with: { recursive: false, ctes: [cte("u", unionOf(c))] } }
		: {
				...deleting("e", "v"),
				with: {
					recursive: false,
					ctes: [
						cte("u", unionOf(c)),
						cte(
							"v",
							operandSelect(
								core(
									[targetAs(col("d", "ctid"), "t")],
									[table("app", "w", "d"), cteRefAs("u", "x")],
									eq(col("d", "ctid"), col("x", "t"))
								)
							)
						)
					]
				}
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

/** The model's bindings of the DELETE's read, by field and text, sorted by field. */
const expected = (c: Case): ReadonlyArray<string> => {
	const arms = armBindings(c)
	return Arr.flatMap(["a", "id"], (field) => {
		const slots = Arr.flatMap(arms, (m) => {
			const slot = m.get(field)
			return slot === undefined ? [] : [slot]
		})
		const [lo, hi] = Arr.sort([...new Set(slots)], Order.Number)
		const by: ReadBinding | undefined =
			arms.length === 0 || slots.length < arms.length || lo === undefined
				? undefined
				: hi === undefined
					? p(lo)
					: { kind: "union", members: [p(lo), p(hi)] }
		return by === undefined ? [] : [`${field} ${bindingText(by)}`]
	})
}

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
		reader: g.draw(element(["directly", "through a read at its ctid"] as const))
	})),
	{
		box: "WITH u AS (SELECT a.ctid FROM app.w a [UNION ALL SELECT b.ctid FROM app.w | app.r b], as is | grouped) DELETE FROM app.w at u's ctid, directly | through a read of app.w at u's ctid",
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
						Option.match(deleted, { onNone: () => [], onSome: (r) => r.group?.bound ?? [] }),
						(b) => `${b.field} ${bindingText(b.by)}`
					),
					expected(c),
					`a ${c.first}, b ${c.second}, ${c.shape}, read ${c.reader}: the DELETE's read binds`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model: each field every arm's read binds, to the UNION of their placeholders; nothing where an arm reads another table"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\t\tif (b.column !== rowIdentity || (b.by.kind !== "column" && b.by.kind !== "union")) {\n',
				replacement: '\t\tif (b.column !== rowIdentity || b.by.kind !== "column") {\n',
				why: "A UNION's ctid names no read, as before: generated-pk's stratum binds none of Doc's keys and is refused at Bundle; the property fails at every case with a second arm."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\treturn reads.length === members.length && isNonEmpty(reads) ? reads : undefined\n",
				replacement: "\t\treturn isNonEmpty(reads) ? reads : undefined\n",
				why: "A UNION's ctid names its arms' reads of the table alone, the others dropped: a's key binds the DELETE, whose ctid may be the row of R's that b found; the property fails where b reads app.r."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\t\tconst by = each.length === reads.length ? unionBinding(each) : undefined\n",
				replacement: "\t\t\t\tconst by = unionBinding(each)\n",
				why: "A field one arm's read binds binds the DELETE, the other arm's rows unbound at it: a's c_id binds it where b reads every row or at c_a; the property fails there."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\t\t\t\treturn [isNonEmpty(more) ? { kind: "union", arms: [only, ...more] } : only]\n',
				replacement: "\t\t\t\treturn [only]\n",
				why: "A read at a UNION's ctid holds its first arm's binding alone: e, at the ctid of d's row, binds p1 where b's read binds p2; the property fails there, read through d."
			}
		]
	}
)
