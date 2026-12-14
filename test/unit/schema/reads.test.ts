/**
 * The read forms past a union of rules, as the description holds them: a nearest search names the attribute it ranks
 * by and its count, and a page its orderings and form, each over its input read; an attribute its read's heading lacks
 * is refused where the search or the page is built.
 *
 * Oracle: the specification, desc.ts's RelationExpr `nearest` and `page` nodes and query.ts's Nested stage.
 */

import * as g from "@bjornpagen/grizzle-schema"
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = ["a nearest search", "a bidirectional page", "an attribute of another read"] as const
type Case = (typeof cases)[number]

const Doc = g.relation("Doc", { id: g.int8, embedding: g.vector(3) }, (d) => [d.id])
const L = g.schema("ReadForms", [Doc], [])
const probe = g.typed(g.vector(3), "[1,2,3]")

const docs = () =>
	g.query("docs", L).rule((r) => {
		const { d } = r.vars({ d: Doc })
		return r
			.atom(Doc, { id: d.id, embedding: d.embedding })
			.project({ id: d.id, distance: g.cosineDistance(d.embedding, probe) })
	})

const reads: Readonly<Record<Case, () => unknown>> = {
	"a nearest search": () => docs().nearest((h) => h.distance, 5),
	"a bidirectional page": () =>
		docs().page((h) => [g.asc(h.distance), g.desc(h.id)], g.bidirectional),
	"an attribute of another read": () =>
		// @ts-expect-error a search ranks by its own read's attribute; another read's is refused when built too
		docs().nearest(() => Doc.row.embedding, 5)
}

/** The query's body with its rules elided: each stage past them, innermost last. */
type Stage =
	| { readonly kind: "nearest"; readonly by: string; readonly count: D.Count }
	| { readonly kind: "page"; readonly by: ReadonlyArray<D.Ordering>; readonly form: string }

const expected: Readonly<Record<Exclude<Case, "an attribute of another read">, Stage>> = {
	"a nearest search": { kind: "nearest", by: "distance", count: { kind: "literal", count: 5 } },
	"a bidirectional page": {
		kind: "page",
		by: [
			{ attribute: "distance", direction: "asc" },
			{ attribute: "id", direction: "desc" }
		],
		form: "bidirectional"
	}
}

const stageOf = (body: D.RelationExpr): Option.Option<Stage> => {
	switch (body.kind) {
		case "nearest":
			return body.input.kind === "rules"
				? Option.some({ kind: "nearest", by: body.by, count: body.count })
				: Option.none()
		case "page":
			return body.input.kind === "rules"
				? Option.some({ kind: "page", by: body.by, form: body.form })
				: Option.none()
		case "rules":
		case "values":
		case "recursive":
		case "nest":
		case "order":
		case "take":
			return Option.none()
	}
}

const describe = (c: Case) =>
	descOf(
		repoRoot,
		Arr.map(Rec.toEntries({ L, read: reads[c]() }), ([name, value]) => ({
			module: "reads.schema.ts",
			export: name,
			value
		}))
	)

export const aSearchOrAPageIsDescribedOverItsReadByItsOwnAttributes = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const described = describe(c)
				if (c === "an attribute of another read") {
					assert.ok(
						described.kind === "refused" &&
							Arr.some(
								described.refusals,
								(r) => r.code === "GZ0103" && r.message === "the result has no attribute embedding"
							),
						"a search over another read's attribute is refused GZ0103"
					)
					return
				}
				assert.ok(described.kind !== "refused", `${c} is described`)
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer")
				)
				const query = Option.getOrElse(Arr.head(layer.queries), () => assert.fail("the query"))
				assert.deepEqual(stageOf(query.body), Option.some(expected[c]), "the stage over its rules")
			}),
		oracle: {
			kind: "specification",
			name: "desc.ts's nearest and page nodes, query.ts's Nested stage"
		},
		box: "a nearest search, a bidirectional page, and a search over another read's attribute",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/query.ts",
				original: "...notInHeading(e.tags, [attribute], span)",
				replacement: "",
				why: "A search ranks by an attribute its read lacks, which the engine meets as an internal error."
			},
			{
				file: "packages/schema/src/query.ts",
				original: 'l.spanned({ kind: "page", input, by, form: form.pageForm }, span)',
				replacement: 'l.spanned({ kind: "page", input, by, form: "keyset" as const }, span)',
				why: "A page's form is dropped: every page reads as a keyset."
			},
			{
				file: "packages/schema/src/query.ts",
				original:
					'l.spanned({ kind: "nearest", input, by: attribute, count: countOf(count) }, span)',
				replacement: 'l.spanned({ kind: "take", input, count: countOf(count) }, span)',
				why: "A search lowers as a take: its result is the first k in the canonical order, not the nearest."
			}
		]
	}
)
