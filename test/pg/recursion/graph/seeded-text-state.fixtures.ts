/** What the properties of seeded-text-state.test.ts read: its spaces, models and helpers. */

import { type Gen, int, subarray } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import type { Term } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { contained, schema as declareSchema, on, relation } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { publicCase } from "#test/pg/recursion/graph/support.ts"
import type { GenContainment } from "#test/support/oracle/gen/schema.ts"
import type { LabelledCase } from "#test/support/oracle/runner.ts"
import { upTo } from "#test/support/up-to.ts"

/**
 * A recursive attachment seeded once from its parents' keys (lower/shapes/attach-recursive, R37) whose state carries a
 * text its seed and its step define apart: the seed a literal or a parameter, of the database's default collation, and
 * the step an edge's stored label, collated pg_c_utf8 as every stored text is. Every term of a recursion casts its
 * state to the state column's type collated as a column of it (shapes/recursion/terms.ts stateTargets), so PostgreSQL's
 * recursive collation agreement holds of the seeded recursion as it does of the pipelined one; a seed left at the
 * default collation is PostgreSQL's 42P21, the recursive query's column of one collation in its non-recursive term and
 * another overall.
 *
 * A case draws a graph over up to six vertices, each ordered pair an edge or not, each edge labelled by a word, and
 * whether the seed's text is a literal or a parameter; every vertex is a parent, each attached the vertices one or more
 * steps below it, each with the label of the edge that reached it, or the seed's text at the first step.
 */

const text = str.regex("^[a-z]{1,8}$")

const V = relation("V", { id: int4 }, ["id"])

const E = relation("E", { from: int4, to: int4, label: text }, ["from", "to"])

const Net = declareSchema(
	"Net",
	[V, E],
	[contained(on(E, "from"), on(V, "id")), contained(on(E, "to"), on(V, "id"))]
)

const containments: ReadonlyArray<GenContainment> = [
	{
		from: { relation: "E", fields: [statedFieldName("from")] },
		to: { relation: "V", fields: [statedFieldName("id")] }
	},
	{
		from: { relation: "E", fields: [statedFieldName("to")] },
		to: { relation: "V", fields: [statedFieldName("id")] }
	}
]

const intLit = (n: number): TypedLiteral => ({ kind: "int", value: BigInt(n) })

const word = (s: string): TypedLiteral => ({ kind: "text", value: s })

/** The word of label `i`: the letters from a. */
const wordOf = (i: number): string => String.fromCharCode(0x61 + i)

/** Where the seed's text comes from: a literal of the query or a parameter. */
type SeedText = "literal" | "parameter"

/** A drawn case: a labelled graph over the vertices 0 … n - 1, and the seed text's source. */
interface Sketch {
	readonly vertices: number
	readonly edges: ReadonlyArray<readonly [from: number, to: number, label: number]>
	readonly seed: SeedText
}

export const sketchGen: Gen<Sketch> = (source) => {
	const vertices = source.draw(int(1, 6))
	const each = upTo(vertices, (i) => i)
	const pairs = source.draw(
		subarray(Arr.flatMap(each, (a) => Arr.map(each, (b) => [a, b] as const)))
	)
	return {
		vertices,
		edges: Arr.map(pairs, ([a, b]) => [a, b, source.draw(int(0, 3))] as const),
		seed: source.draw(int(0, 1)) === 0 ? "literal" : "parameter"
	}
}

/** The seed's text, the word of no label. */
const seedWord = "seed"

/** The vertices one or more steps below the parent's id, each with the label of the edge that reached it. */
const below = (from: Term<number, unknown, unknown, "int4">, seed: SeedText) =>
	query(Net).recursive("Below", {
		row: { node: int4, tag: text },
		base: [
			(r) => {
				const { to } = v(E, "e")
				return r
					.match(E, { from, to })
					.find({ node: to, tag: seed === "literal" ? seedWord : r.param("tag", text) })
			}
		],
		rec: [
			(r, self) => {
				const { node } = v(self, "self")
				const { to, label } = v(E, "e")
				return r
					.match(self, { node })
					.match(E, { from: node, to, label })
					.find({ node: to, tag: label })
			}
		]
	})

/** Every vertex, attached the vertices below it. */
const attached = (seed: SeedText) =>
	query(Net)
		.rule((r) => {
			const { id } = v(V, "vertex")
			return r.match(V, { id }).find({ id })
		})
		.attach("below", (p) => below(p.id, seed), "array")

/** The sketch's case: its graph's facts and the attaching query, its parameter the seed's word where it is one. */
export const caseOfSketch = (k: Sketch): LabelledCase =>
	publicCase({
		schema: Net,
		name: "Net",
		relations: ["V", "E"],
		containments,
		facts: {
			V: upTo(k.vertices, (i) => [intLit(i)]),
			E: Arr.map(k.edges, ([a, b, l]) => [intLit(a), word(wordOf(l)), intLit(b)])
		},
		label: `seeded from a ${k.seed}`,
		query: attached(k.seed),
		params: k.seed === "literal" ? {} : { tag: word(seedWord) }
	})

export type SeededFeature =
	| `seeded from a ${SeedText}, with rows`
	| `seeded from a ${SeedText}, none`
