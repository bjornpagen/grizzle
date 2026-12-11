/**
 * A read at `ctid = <a ctid>` whose ctid's equality class holds two stored rows' ctids (ClassBound), `d.ctid = x.t AND
 * d.ctid = y.t` or `d.ctid = x.t AND d.ctid = ANY (ARRAY(SELECT DISTINCT y.t FROM v AS y))`, reads the row each member
 * that is the ctid of a read of the same table names, every member holding the ctid's value, so it binds each field any
 * of those reads binds, to the least of their bindings (program/isolation/extract.ts identifiedBy, fields); a member
 * that is another table's read's ctid names no row of it. Since the facts read a column among an array's values as
 * equal to them (equalitiesOf), a family's delete at its keyset's rows, `ctid = h.row AND ctid = ANY (ARRAY(SELECT
 * DISTINCT row FROM <keyset>))` (write/family/keyset.ts, write/probe.ts amongHeld), holds its ctid in a class of two: a
 * class of ctids named no read, so den's slice's fanRetire and reviewRetire bound none of the deleted row's keys and
 * were refused BorrowRefused (lane G-SERVING).
 *
 * The box: WITH u AS (SELECT a.ctid AS t FROM app.w | app.r AS a [WHERE a.c_id = $1 [AND a.c_a = $2]]), v AS (SELECT
 * b.ctid AS t FROM app.w | app.r AS b [WHERE b.c_id = $2 | b.c_a = $2]) DELETE FROM app.w AS d USING u AS x[, v AS y]
 * WHERE d.ctid = x.t AND (d.ctid = y.t | d.ctid = ANY (ARRAY(SELECT DISTINCT y.t FROM v AS y))), u's conjunct first or
 * v's: 4 x 4 x 2 x 2 = 64 cases.
 *
 * Oracle: a model: d binds each field a member's read of app.w binds, to its placeholder, the least, $1 before $2,
 * where both reads bind it, whichever conjunct comes first; a read of every row binds none; nothing where neither
 * member reads app.w.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order } from "effect"
import { bindingText, type FieldBinding } from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { Delete, Expr, FromItem } from "#compiler/sql/ast.ts"
import {
	arrayInside,
	col,
	core,
	cte,
	cteRefAs,
	distinctCore,
	eq,
	objectName,
	operandSelect,
	param,
	select,
	table,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { writtenCorrelated } from "#compiler/sql/written.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

type First = "W at c_id = $1" | "W at c_id = $1 and c_a = $2" | "W at every row" | "R at c_id = $1"
type Second = "W at c_id = $2" | "W at c_a = $2" | "W at every row" | "R at c_id = $2"
type Form = "two equalities" | "an equality and an array"
type Leading = "u's first" | "v's first"

interface Case {
	readonly first: First
	readonly second: Second
	readonly form: Form
	readonly order: Leading
}

const at = (alias: string, column: string, slot: number): Expr =>
	eq(col(alias, column), param(slot, types.integer))

/** What a CTE's read binds, field to placeholder, if it reads app.w; none where it reads app.r. */
const readOf = (read: First | Second): ReadonlyMap<string, number> | undefined => {
	switch (read) {
		case "W at c_id = $1":
			return new Map([["id", 1]])
		case "W at c_id = $1 and c_a = $2":
			return new Map([
				["id", 1],
				["a", 2]
			])
		case "W at c_id = $2":
			return new Map([["id", 2]])
		case "W at c_a = $2":
			return new Map([["a", 2]])
		case "W at every row":
			return new Map()
		case "R at c_id = $1":
		case "R at c_id = $2":
			return undefined
	}
}

/** SELECT <alias>.ctid AS t FROM app.w | app.r AS <alias> [WHERE ...] */
const ctidsOf = (read: First | Second, alias: string) =>
	operandSelect(
		core(
			[targetAs(col(alias, "ctid"), "t")],
			[table("app", read === "R at c_id = $1" || read === "R at c_id = $2" ? "r" : "w", alias)],
			read === "W at c_id = $1" || read === "R at c_id = $1"
				? [at(alias, "c_id", 1)]
				: read === "W at c_id = $1 and c_a = $2"
					? [at(alias, "c_id", 1), at(alias, "c_a", 2)]
					: read === "W at c_id = $2" || read === "R at c_id = $2"
						? [at(alias, "c_id", 2)]
						: read === "W at c_a = $2"
							? [at(alias, "c_a", 2)]
							: []
		)
	)

const statementOf = (c: Case): Delete => {
	const ofU = eq(col("d", "ctid"), col("x", "t"))
	const ofV: Expr =
		c.form === "two equalities"
			? eq(col("d", "ctid"), col("y", "t"))
			: {
					kind: "equalsAny",
					expr: col("d", "ctid"),
					array: arrayInside(writtenCorrelated, () =>
						select(distinctCore([targetAs(col("y", "t"), "t")], [cteRefAs("v", "y")], []))
					),
					schema: undefined
				}
	const using: ReadonlyArray<FromItem> =
		c.form === "two equalities" ? [cteRefAs("u", "x"), cteRefAs("v", "y")] : [cteRefAs("u", "x")]
	return {
		kind: "delete",
		with: {
			kind: "ctes",
			recursive: false,
			ctes: [cte("u", ctidsOf(c.first, "a")), cte("v", ctidsOf(c.second, "b"))]
		},
		table: objectName("app", "w"),
		alias: "d",
		using,
		where: c.order === "u's first" ? [ofU, ofV] : [ofV, ofU],
		returning: []
	}
}

/** The model's bindings of the DELETE's read, `<field> <binding>`, by field: each W read's, the least placeholder. */
const expected = (c: Case): ReadonlyArray<string> => {
	const reads = Arr.flatMap([readOf(c.first), readOf(c.second)], (r) =>
		r === undefined ? [] : [r]
	)
	const fields = Arr.sort(Arr.dedupe(Arr.flatMap(reads, (r) => [...r.keys()])), Order.String)
	return Arr.map(fields, (field) => {
		const slots = Arr.flatMap(reads, (r) => {
			const slot = r.get(field)
			return slot === undefined ? [] : [slot]
		})
		const least = Arr.reduce(slots, Number.POSITIVE_INFINITY, (m, s) => Math.min(m, s))
		return `${field} ${bindingText({ kind: "param", name: `p${least}` })}`
	})
}

export const aReadAtAClassOfCtidsBindsWhatEachMembersReadBinds = property.exhaust(
	finite((g) => ({
		first: g.draw(
			element([
				"W at c_id = $1",
				"W at c_id = $1 and c_a = $2",
				"W at every row",
				"R at c_id = $1"
			] as const)
		),
		second: g.draw(
			element(["W at c_id = $2", "W at c_a = $2", "W at every row", "R at c_id = $2"] as const)
		),
		form: g.draw(element(["two equalities", "an equality and an array"] as const)),
		order: g.draw(element(["u's first", "v's first"] as const))
	})),
	{
		box: "WITH u AS (SELECT a.ctid FROM app.w | app.r a), v AS (SELECT b.ctid FROM app.w | app.r b) DELETE FROM app.w d USING u x[, v y] WHERE d.ctid = x.t AND (d.ctid = y.t | d.ctid = ANY (ARRAY(SELECT DISTINCT y.t FROM v y))), either first",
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
					`u ${c.first}, v ${c.second}, ${c.form}, ${c.order}: the DELETE's read binds`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model: each field a member's read of app.w binds, to its placeholder, the least where both bind it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\t\tconst members = b.by.kind === "class" ? b.by.members : [b.by]\n',
				replacement: '\t\tconst members = b.by.kind === "class" ? [] : [b.by]\n',
				why: "A class of ctids names no read, as before: den's fanRetire and reviewRetire bind none of the deleted row's keys and are refused BorrowRefused; the property fails wherever a member reads app.w at a key."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\treturn members.flatMap((by) => identifiedAt(body, rel, by) ?? [])\n",
				replacement:
					"\t\treturn members.flatMap((by) => identifiedAt(body, rel, by) ?? []).slice(0, 1)\n",
				why: "A class names the first of its members' reads alone, as a loop that stopped at it did: d binds nothing where that read is of every row and the other binds a key, and no a where it binds id alone and the other a; the property fails there."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\t\tconst by = equalValues(namedAt(field))\n",
				replacement: "\t\t\t\tconst by = namedAt(field)[0]\n",
				why: "A field two members' reads bind stands at the first conjunct's binding: d binds id at $2 where v's conjunct comes first and both reads bind id; the property fails there."
			}
		]
	}
)
