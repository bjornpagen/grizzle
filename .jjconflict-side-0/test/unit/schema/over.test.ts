/**
 * Served queries are read at their reader's parameters one way, `.over`: a query's, a transition's, a nested read's.
 * A reader over served queries describes as the binding written out (its parameters each served query's and its own,
 * each served query an atom bound at the reader's parameters of the same names); a parameter two of them declare is
 * one parameter where they declare it at one type (one description: a text's bound and patterns, a relation parameter's
 * heading in any order, a refinement's definition, never its name alone) and refused GZ0103 at `.over`, naming both,
 * at two, every declaration's refusals kept; every arm of its union reads the served rows; and a `.bind` of every
 * parameter to the reader's of the same name, what `.over` states, is refused GZ0103 naming `.over`, while a partial
 * or renamed binding stays `.bind`'s.
 *
 * Oracle: the specification, program.ts QueryGated.over's and identityRefusals' JSDoc, query.ts overRead's.
 */

import * as g from "@bjornpagen/grizzle-schema"
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order, String as Str } from "effect"
=======
import { assertThat, multisetOf, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { assertThat, multisetOf, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { assertThat, multisetOf, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { repoRoot } from "#test/support/files.ts"

const Sitting = g.relation("Sitting", { stage: g.int8, child: g.int8 }, (r) => [r.stage])
const Mark = g.relation("Mark", { stage: g.int8 }, (r) => [r.stage])
const Delivery = g.schema("Delivery", [Sitting, Mark], [])

const sittings = g
	.query("sittings", Delivery)
	.params({ learner: g.int8 })
	.rule((r, p) => {
		const { stage, child } = r.vars({ s: Sitting }).s
		return r.atom(Sitting, { stage, child }).select(g.eq(child, p.learner)).project({ stage })
	})

/** A second served query of `learner`, at sittings' type or another. */
const childrenOf = (name: string, learner: typeof g.int8 | typeof g.int4) =>
	g
		.query(name, Delivery)
		.params({ learner })
		.rule((r, p) => {
			const { stage, child } = r.vars({ s: Sitting }).s
			return r
				.atom(Sitting, { stage, child })
				.select(g.eq(child, p.learner))
				.project({ stage, child })
		})

const children = childrenOf("children", g.int8)
const childrenWide = childrenOf("childrenWide", g.int4)

const Note = g.relation("Note", { id: g.int8, code: g.str.bytes(8) }, (r) => [r.id])
const Notes = g.schema("Notes", [Note], [])

/** A served query of one parameter `x` of `spec`, projecting it beside each note. */
const codeOf = <T extends g.Text | g.Refinement<string, g.Text, string>["ty"]>(
	name: string,
	spec: g.FieldType<T>
) =>
	g
		.query(name, Notes)
		.params({ x: spec })
		.rule((r, p) => {
			const { id } = r.vars({ n: Note }).n
			return r.atom(Note, { id }).project({ id, x: p.x })
		})

/** A served query of one relation parameter `rows` of `heading`, reading its rows. */
const rowsOf = (name: string, heading: { readonly a: typeof g.int8; readonly b: typeof g.int8 }) =>
	g
		.query(name, Notes)
		.params({ rows: g.relationParam(heading) })
		.rule((r, p) => {
			const { a } = r.vars({ x: p.rows }).x
			return r.atom(p.rows, { a }).project({ a })
		})

/** Two served queries over Notes and the reader over both, each case's pair. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const pairOf = (c: Case): readonly [g.AnyServed, g.AnyServed] => {
=======
const pairOf = (c: PairCase): readonly [g.AnyServed, g.AnyServed] => {
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
const pairOf = (c: PairCase): readonly [g.AnyServed, g.AnyServed] => {
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
const pairOf = (c: PairCase): readonly [g.AnyServed, g.AnyServed] => {
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	switch (c) {
		case "texts of two bounds":
			return [codeOf("short", g.str.bytes(8)), codeOf("long", g.str.bytes(9))]
		case "texts of one bound and two patterns":
			return [
				codeOf("digits", g.str.matchingWithin(g.regex("^[0-9]+$"), 8)),
				codeOf("letters", g.str.matchingWithin(g.regex("^[a-z]+$"), 8))
			]
		case "two refinements of one name":
			return [
				codeOf("narrow", g.refinement("Code", g.str.bytes(8))),
				codeOf("wide", g.refinement("Code", g.str.bytes(9)))
			]
		case "relation parameters of one heading in another order":
			return [rowsOf("ab", { a: g.int8, b: g.int8 }), rowsOf("ba", { b: g.int8, a: g.int8 })]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		default:
=======
		case "one parameter of a refused type":
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		case "one parameter of a refused type":
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		case "one parameter of a refused type":
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			return [codeOf("refusedOnce", g.str.bytes(0)), codeOf("refusedTwice", g.str.bytes(0))]
	}
}

const pairCases = [
	"texts of two bounds",
	"texts of one bound and two patterns",
	"two refinements of one name",
	"relation parameters of one heading in another order",
	"one parameter of a refused type"
] as const
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
type PairCase = (typeof pairCases)[number]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
type PairCase = (typeof pairCases)[number]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
type PairCase = (typeof pairCases)[number]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

const cases = [
	...pairCases,
	"a query over, its own parameters apart",
	"a query over, its own parameter named as the served one's at another type",
	"a query over two served queries of one parameter",
	"a union over served queries, each arm reading them",
	"a query over two served queries of one name at two types",
	"a transition over",
	"a nested read over",
	"a full identity bind",
	"a renamed bind"
] as const
type Case = (typeof cases)[number]

/** The query reading the sitting's rows, as each case writes it. */
const readerOf = (c: Case): unknown => {
	switch (c) {
		case "a query over, its own parameters apart":
		case "a query over, its own parameter named as the served one's at another type":
			return g
				.query("reader", Delivery)
				.over(
					[sittings],
					c === "a query over, its own parameters apart" ? { floor: g.int8 } : { learner: g.int4 }
				)
				.rule((r, _p, [rows]) => {
					const { stage } = r.vars({ s: rows }).s
					return r.atom(rows, { stage }).project({ stage })
				})
		case "a query over two served queries of one parameter":
		case "a query over two served queries of one name at two types":
			return g
				.query("reader", Delivery)
				.over(
					[
						sittings,
						c === "a query over two served queries of one parameter" ? children : childrenWide
					],
					{}
				)
				.rule((r, _p, [rows, childRows]) => {
					const { stage } = r.vars({ s: rows }).s
					return r.atom(rows, { stage }).atom(childRows, { stage }).project({ stage })
				})
		case "a union over served queries, each arm reading them":
			return g
				.query("reader", Delivery)
				.over([sittings, children], {})
				.rule((r, _p, [rows]) => {
					const { stage } = r.vars({ s: rows }).s
					return r.atom(rows, { stage }).project({ stage })
				})
				.rule((r, _p, [, childRows]) => {
					const { stage } = r.vars({ c: childRows }).c
					return r.atom(childRows, { stage }).project({ stage })
				})
		case "texts of two bounds":
		case "texts of one bound and two patterns":
		case "two refinements of one name":
		case "relation parameters of one heading in another order":
		case "one parameter of a refused type": {
			const [first, second] = pairOf(c)
			return [
				first,
				second,
				g
					.query("reader", Notes)
					.over([first, second], {})
					.rule((r) => {
						const { id } = r.vars({ n: Note }).n
						return r.atom(Note, { id }).project({ id })
					})
			]
		}
		case "a transition over":
			return g.updateProgram(
				"reader",
				Delivery,
				g.call,
				g
					.transition(Delivery)
					.over([sittings], {})
					.changes((u, _p, [rows]) => [
						u.readBack("marked", (q) =>
							q.rule((r) => {
								const { stage } = r.vars({ s: rows }).s
								return r.atom(rows, { stage }).project({ stage })
							})
						),
						u.insert(Mark, g.tuples(Mark, [{ stage: 1n }]))
					]),
				[],
				[],
				() => []
			)
		case "a nested read over":
			return g
				.query("reader", Delivery)
				.params({ learner: g.int8 })
				.rule((r) => {
					const { stage } = r.vars({ m: Mark }).m
					return r.atom(Mark, { stage }).project({ stage })
				})
				.nest(
					{
						sittings: (child) =>
							child.over([sittings]).rule((r, _p, [rows]) => {
								const { stage } = r.vars({ s: rows }).s
								return r.atom(rows, { stage }).project({ stage })
							})
					},
					g.many
				)
		case "a full identity bind":
			return g
				.query("reader", Delivery)
				.params({ learner: g.int8 })
				.rule((r, p) => {
					const rows = sittings.bind({ learner: p.learner })
					const { stage } = r.vars({ s: rows }).s
					return r.atom(rows, { stage }).project({ stage })
				})
		case "a renamed bind":
			return g
				.query("reader", Delivery)
				.params({ who: g.int8 })
				.rule((r, p) => {
					const rows = sittings.bind({ learner: p.who })
					const { stage } = r.vars({ s: rows }).s
					return r.atom(rows, { stage }).project({ stage })
				})
	}
}

/** The reader's query in the description, when it is one. */
const readerIn = (described: ReturnType<typeof descOf>): D.Query | undefined =>
	described.kind === "described"
		? Arr.flatMap(described.inputs, (i) =>
				Arr.flatMap(i.description.schemas, (s) => Arr.filter(s.queries, (q) => q.name === "reader"))
			)[0]
		: undefined

const refusedWith = (described: ReturnType<typeof descOf>, text: string): boolean =>
	described.kind === "refused" &&
	Arr.some(described.refusals, (r) => r.code === "GZ0103" && Str.includes(text)(r.message))

/** The served query bound at the reader's parameter `learner`, the atom `.over` writes. */
const boundAtLearner: D.Source = {
	kind: "query",
	name: "sittings",
	bind: [{ name: "learner", value: { kind: "param", name: "learner" } }],
	rows: []
}

export const servedQueriesAreReadOneWay = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const read = readerOf(c)
				const described = descOf(
					repoRoot,
					Arr.isArray(read)
						? [
								{ module: "over.schema.ts", export: "Notes", value: Notes },
								...Arr.map(read, (value, i) => ({
									module: "over.schema.ts",
									export: i === read.length - 1 ? "reader" : `served${i}`,
									value
								}))
							]
						: [
								{ module: "over.schema.ts", export: "Delivery", value: Delivery },
								{ module: "over.schema.ts", export: "sittings", value: sittings },
								{ module: "over.schema.ts", export: "children", value: children },
								{ module: "over.schema.ts", export: "childrenWide", value: childrenWide },
								{ module: "over.schema.ts", export: "reader", value: read }
							]
				)
				switch (c) {
					case "texts of two bounds":
						return assert.ok(
							refusedWith(described, "parameter x is query short's and query long's at two types"),
							"texts of two bounds are two types"
						)
					case "texts of one bound and two patterns":
						return assert.ok(
							refusedWith(
								described,
								"parameter x is query digits's and query letters's at two types"
							),
							"texts of two patterns are two types"
						)
					case "two refinements of one name":
						return assert.ok(
							refusedWith(described, "parameter x is query narrow's and query wide's at two types"),
							"two refinements of one name and two definitions are two types"
						)
					case "relation parameters of one heading in another order": {
						const reader = readerIn(described)
						assert.ok(reader !== undefined, "a heading in another order is one heading")
						return assert.deepEqual(
							Arr.map(reader.params, (q) => q.name),
							["rows"],
							"one relation parameter"
						)
					}
					case "one parameter of a refused type":
						return assert.ok(
							described.kind === "refused" &&
								Arr.some(described.refusals, (r) =>
									Str.includes("a byte bound is at least one byte")(r.message)
								),
							"a coalesced parameter's refusal is kept"
						)
					case "a query over, its own parameter named as the served one's at another type":
						return assert.ok(
							refusedWith(
								described,
								"parameter learner is query sittings's and the reader's at two types"
							),
							"a parameter two declare is refused, naming both"
						)
					case "a query over two served queries of one name at two types":
						return assert.ok(
							refusedWith(
								described,
								"parameter learner is query sittings's and query childrenWide's at two types"
							),
							"a name two served queries declare at two types is refused, naming both"
						)
					case "a query over two served queries of one parameter": {
						const reader = readerIn(described)
						assert.ok(
							reader !== undefined,
							"the reader over two served queries of one parameter is described"
						)
						return assert.deepEqual(
							Arr.map(reader.params, (p) => p.name),
							["learner"],
							"one parameter, both bound at it"
						)
					}
					case "a union over served queries, each arm reading them": {
						const reader = readerIn(described)
						assert.ok(reader?.body.kind === "rules", "the union is described")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
						return assert.deepEqual(
							Arr.sort(
								Arr.map(reader.body.arms, (arm) => JSON.stringify(arm.atoms[0]?.source)),
								Order.String
							),
							Arr.sort(
								[
									JSON.stringify(boundAtLearner),
									JSON.stringify({ ...boundAtLearner, name: "children" })
								],
								Order.String
							),
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						return assertThat(
							Arr.map(reader.body.arms, (arm) => arm.atoms[0]?.source),
							multisetOf<D.Source | undefined>([
								boundAtLearner,
								{ ...boundAtLearner, name: "children" }
							]),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
							"each arm reads its served query bound at the reader's parameter"
						)
					}
					case "a full identity bind":
						return assert.ok(
							refusedWith(described, "read it with .over([sittings], own)"),
							"a bind of every parameter at the reader's of the same name is refused, naming .over"
						)
					case "a transition over":
						return assert.ok(
							described.kind === "described",
							"the transition over a served query is described"
						)
					case "a renamed bind":
						return assert.ok(described.kind === "described", "a renamed bind is described")
					case "a nested read over": {
						const reader = readerIn(described)
						assert.ok(reader?.body.kind === "nest", "the reader nests a read")
						const child = reader.body.child
						assert.ok(child.kind === "rules", "its child is one rule")
						return assert.deepEqual(
							child.arms[0].atoms[0]?.source,
							boundAtLearner,
							"the nested read binds the served query at the query's parameter of the same name"
						)
					}
					case "a query over, its own parameters apart": {
						const reader = readerIn(described)
						assert.ok(reader !== undefined, "the reader is described")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
						assert.deepEqual(
							Arr.sort(
								Arr.map(reader.params, (p) => p.name),
								Order.String
							),
							["floor", "learner"],
=======
						assertThat(
							Arr.map(reader.params, (p) => p.name),
							setOf(["floor", "learner"]),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
						assertThat(
							Arr.map(reader.params, (p) => p.name),
							setOf(["floor", "learner"]),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
						assertThat(
							Arr.map(reader.params, (p) => p.name),
							setOf(["floor", "learner"]),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
							"its parameters are the served query's and its own"
						)
						const body = reader.body
						assert.ok(body.kind === "rules", "one rule")
						return assert.deepEqual(
							body.arms[0].atoms[0]?.source,
							boundAtLearner,
							"bound at its own"
						)
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "program.ts QueryGated.over's and identityRefusals' JSDoc, query.ts overRead's"
		},
		box: "a query, a transition and a nested read over one served query; a parameter named twice; a full identity bind and a renamed one",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/program.ts",
				original: "decl.decl.lowering.lower(typeLower(new Set([...expanding, decl.decl])))",
				replacement: "decl.decl.name",
				why: "Two refinements of one name and two definitions are taken for one type: the served queries' contracts silently merge."
			},
			{
				file: "packages/schema/src/program.ts",
				original: "\t\t\t\t\tfinishing(o.specs, o.params, first),\n\t\t\t\t\trun\n",
				replacement:
					"\t\t\t\t\tfinishing(o.specs, o.params, first),\n\t\t\t\t\t(b: typeof body) => run(b === body ? b : body)\n",
				why: "A later arm of a union over served queries reads no served rows: it has no legal form."
			},
			{
				file: "packages/schema/src/program.ts",
				original: "return first < i && key !== firstKey",
				replacement: "return first < i",
				why: "A parameter two served queries declare at one type is refused: qti-pie's readers have no legal form."
			},
			{
				file: "packages/schema/src/program.ts",
				original: "return first < i && key !== firstKey",
				replacement: "return false",
				why: "A parameter declared at two types is merged into one, the served query's read at the reader's own."
			},
			{
				file: "packages/schema/src/program.ts",
				original: "\t\tnames.length > 0 &&\n",
				replacement: "\t\tnames.length < 0 &&\n",
				why: "A full identity bind is a second way to write .over."
			}
		]
	}
)
