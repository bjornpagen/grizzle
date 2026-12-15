/**
 * The writer's one guard at its boundary (value.ts givenTerm): a value given where a term goes that is no term this
 * surface made is refused GZ0102 at its module and line, naming what was given, never a TypeError inside describe.
 * METIS-DX's four kinds: a raw constant cell where an operand goes (a v1 closed id's cell), an untyped JavaScript
 * literal in a head, a type passed where its value is meant (`g.str.bytes(3)` for `g.str.bytes(3).of("abc")`), and
 * a Decimal parse result where a term goes; and a host value where an operator takes only terms (a JavaScript
 * `true` beside a term in `g.and`).
 *
 * Oracle: the specification, value.ts givenTerm's JSDoc.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = [
	"a raw constant cell",
	"an untyped literal in a head",
	"a type as a value",
	"a Decimal",
	"a host value where an operator takes a term"
] as const
type Case = (typeof cases)[number]

const Kind = g.unorderedEnumeration("Kind", ["open", "shut"])
const Item = g.relation(
	"Item",
	{ id: g.int8, kind: Kind.one, note: g.str.bytes(3), weight: g.numericOf(4, 2) },
	(i) => [i.id]
)
const L = g.schema("Given", [Item], [])

/** The value each case gives where a term goes: a JavaScript caller's, which tsc does not see. */
const given = (c: Case): unknown =>
	c === "a raw constant cell"
		? { handle: "open" }
		: c === "an untyped literal in a head"
			? 5
			: c === "a type as a value"
				? g.str.bytes(3)
				: g.Decimal.fromText("1")

/** A query reading the given value: in a head for the literal, as an operand otherwise. */
const queryOf = (c: Case) =>
	g.query("items", L).rule((r) => {
		const { i } = r.vars({ i: Item })
		const v = given(c)
		const read = r.atom(Item, { id: i.id, kind: i.kind, note: i.note, weight: i.weight })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		if (c === "an untyped literal in a head") {
			const headed: ReturnType<typeof read.project<{ readonly id: typeof i.id }>> = Reflect.apply(
				read.project,
				read,
				[{ id: i.id, n: v }]
			)
			return headed
		}
		const predicate: g.Expr<g.Prim<"bool">, never> = c === "a raw constant cell"
			? Reflect.apply(g.eq, undefined, [i.kind, v])
			: c === "a type as a value"
				? Reflect.apply(g.eq, undefined, [i.note, v])
				: c === "a Decimal"
					? Reflect.apply(g.gt, undefined, [i.weight, v])
					: Reflect.apply(g.and, undefined, [g.gt(i.id, 0n), true])
		return read.select(predicate).project({ id: i.id })
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		switch (c) {
			case "an untyped literal in a head":
				// @ts-expect-error a head's attribute is a term: an untyped value is refused by type
				return read.project({ id: i.id, n: v })
			case "a raw constant cell":
				// @ts-expect-error an operand is a term: a raw cell is refused by type
				return read.select(g.eq(i.kind, v)).project({ id: i.id })
			case "a type as a value":
				// @ts-expect-error an operand is a term: a type is refused by type
				return read.select(g.eq(i.note, v)).project({ id: i.id })
			case "a Decimal":
				// @ts-expect-error an operand is a term: a host Decimal is refused by type
				return read.select(g.gt(i.weight, v)).project({ id: i.id })
			case "a host value where an operator takes a term":
				// @ts-expect-error an operator takes terms: a host boolean is refused by type
				return read.select(g.and(g.gt(i.id, 0n), true)).project({ id: i.id })
		}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	})

export const aValueOfNoTermIsRefusedWhereItIsGiven = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const items = queryOf(c)
				const described = descOf(repoRoot, [
					{ module: "given.schema.ts", export: "L", value: L },
					{ module: "given.schema.ts", export: "Kind", value: Kind },
					{ module: "given.schema.ts", export: "items", value: items }
				])
				assert.ok(
					described.kind === "refused" &&
						Arr.some(
							described.refusals,
							(r) => r.code === "GZ0102" && Str.includes(", no term: write a term")(r.message)
						),
					`${c} is refused GZ0102 where it is given, never a TypeError`
				)
			}),
		oracle: { kind: "specification", name: "value.ts givenTerm's JSDoc" },
		box: "a raw cell and a type and a Decimal as operands, and a JavaScript number in a head",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/value.ts",
				original: "if (strays.length > 0) {",
				replacement: "if (false) {",
				why: "An operand that is no term reaches the writer, which fails on a member it lacks (a TypeError)."
			},
			{
				file: "packages/schema/src/rule.ts",
				original: "isAggregate(v) ? v : givenTerm(v, span, `head attribute ${attribute}`)",
				replacement: "v",
				why: "A JavaScript number in a head reaches the writer as a head value it reads members of."
			}
		]
	}
)
