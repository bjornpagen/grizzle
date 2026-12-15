/**
 * A span names its node by the node's position in the canonical text, never by its object: a writer reusing one object
 * at two places (a type two attributes share, a query's rows bound twice) is a node at each, so every node after it is
 * located where it was written. Before, preorder numbered objects, a reused one once, and every node after it took the
 * span of a node further on (QTI's putAdvanced, its nine semijoin refusals at writes-put.schema.ts:432-434, were
 * reported at reads-filters.schema.ts:2165, and its query and its layer had no span at all).
 *
 * Oracle: the specification, desc.ts wire rule 10 (a node is the index of its `{` in the canonical text) read by a
 * walk of the description, each occurrence where it stands, beside the lines this module writes each declaration and semijoin at.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order, Predicate, Record as Rec, String as Str } from "effect"
import { repoRoot } from "#test/support/files.ts"

const Name = g.str.bytes(40)
const A = g.relation("A", { id: g.int8, name: Name, other: Name }, (r) => [r.id])
const B = g.relation("B", { id: g.int8, name: Name }, (r) => [r.id])
const L = g.schema("Spans", [A, B], [])
const named = g.query("named", L).rule((r) => {
	const { a } = r.vars({ a: A })
	return r.atom(A, { id: a.id, name: a.name, other: a.other }).project({ id: a.id })
})
const linked = g.query("linked", L).rule((r) => {
	const { b } = r.vars({ b: B })
	const hasA = r.semijoin(A, { id: b.id })
	return r.atom(B, { id: b.id, name: b.name }).select(hasA).project({ id: b.id })
})

/** Where in the layer each case's node is, by the index of `linked` among its queries and of B among its relations. */
interface At {
	readonly query: number
	readonly relation: number
}

/** The line of this module each case's node was written at: `linked`'s query, `linked`'s semijoin, B. */
const cases = [
	{
		what: "the query after shared types",
		path: (at: At) => `$.schemas[0].queries[${at.query}]`,
		line: 29
	},
	{
		what: "its semijoin",
		path: (at: At) => `$.schemas[0].queries[${at.query}].body.arms[0].selection[0]`,
		line: 31
	},
	{
		what: "a relation of a shared type",
		path: (at: At) => `$.schemas[0].relations[${at.relation}]`,
		line: 23
	}
] as const
type Case = (typeof cases)[number]

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
	Predicate.isObject(v) && !Arr.isArray(v)

/**
 * Each object of the description at its preorder index, as paths: rule 10, each occurrence walked where it stands (a
 * reused object at each), members in name order, as the canonical text writes them.
 */
const pathsOf = (description: unknown): ReadonlyArray<string> => {
	const paths: Array<string> = []
	const walk = (v: unknown, path: string): void => {
		if (Arr.isArray(v)) {
			Arr.forEach(v, (e, i) => walk(e, `${path}[${i}]`))
			return
		}
		if (!isRecord(v)) {
			return
		}
		paths.push(path)
		Arr.forEach(Arr.sort(Rec.keys(v), Order.String), (k) => walk(v[k], `${path}.${k}`))
	}
	walk(description, "$")
	return paths
}

export const aSpanNamesTheNodeWrittenThere = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const described = descOf(repoRoot, [
					{ module: "spans.schema.ts", export: "L", value: L },
					{ module: "spans.schema.ts", export: "named", value: named },
					{ module: "spans.schema.ts", export: "linked", value: linked }
				])
				assert.ok(described.kind === "described", "the module is described")
				const [input] = described.inputs
				assert.ok(input !== undefined, "one installation")
				assert.ok(encodeInput(input).kind === "text", "its input is canonical")
				const paths = pathsOf(input.description)
				const [layer] = input.description.schemas
				const q = Arr.findFirstIndex(layer.queries, (x) => x.name === "linked")
				const r = Arr.findFirstIndex(layer.relations, (x) => x.name === "B")
				assert.ok(q._tag === "Some" && r._tag === "Some", "linked and B are described")
				const path = c.path({ query: q.value, relation: r.value })
				const node = Arr.findFirstIndex(paths, (p) => p === path)
				assert.ok(node._tag === "Some", `${path} is a node`)
				const span = Arr.findFirst(input.spans.spans, (s) => s.node === node.value)
				assert.ok(
					span._tag === "Some" &&
						span.value.line === c.line &&
						Str.endsWith("span-positions.test.ts")(input.spans.files[span.value.file] ?? ""),
					`${c.what} is spanned at line ${c.line}`
				)
			}),
		oracle: { kind: "specification", name: "desc.ts wire rule 10, read from the canonical text" },
		box: "a layer whose relations share one type object, a query, and a query's semijoin",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/wire.ts",
				original: "\t\t\t\tindex.push(x)",
				replacement: "\t\t\t\tif (!index.includes(x)) index.push(x)",
				why: "A reused object is numbered once, so every node after it takes a later node's span."
			},
			{
				file: "packages/schema/src/rule.ts",
				original: "\t\t\t\tat\n\t\t\t),",
				replacement: "\t\t\t\tat\n\t\t\t) && { kind, source: source.source(l), bindings: [] },",
				why: "A semijoin is located at its rule, not at its own call."
			}
		]
	}
)
