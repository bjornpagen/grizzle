/**
 * Text search types and scalar functions in the schema description (`packages/schema/src/desc.ts`): `g.search(cfg)`
 * lowers to `{ kind: "search", configuration: cfg }`, `g.textDocument(cfg, text)` lowers to the `textDocument` compute
 * carrying `cfg` as its first literal argument, and all six match/rank helpers lower to their `ComputeFn` names.
 *
 * Oracle: the specification, desc.ts's Type `search`, SearchConfiguration, and ComputeFn.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { searchConfigurations, type SearchConfiguration } from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { repoRoot } from "#test/support/files.ts"

const describeSearchSchema = (configuration: SearchConfiguration) => {
	const Doc = g.relation(
		"Doc",
		g.withComputed({ body: g.str.any, id: g.int8 }, (r) => ({
			doc: g.computed(g.search(configuration), g.textDocument(configuration, r.body))
		})),
		(d) => [d.id]
	)
	const L = g.schema("SearchDesc", [Doc], [])
	const webQuery = g
		.query("webQuery", L)
		.params({ q: g.str.any })
		.rule((r, p) => {
			const { d } = r.vars({ d: Doc })
			return r
				.atom(Doc, { body: d.body, doc: d.doc, id: d.id })
				.select(g.websearchMatches(d.doc, p.q))
				.project({
					id: d.id,
					rank: g.websearchRank(d.doc, p.q),
					rankCd: g.websearchRankCd(d.doc, p.q)
				})
		})
	const plainQuery = g
		.query("plainQuery", L)
		.params({ q: g.str.any })
		.rule((r, p) => {
			const { d } = r.vars({ d: Doc })
			return r
				.atom(Doc, { body: d.body, doc: d.doc, id: d.id })
				.select(g.plainMatches(d.doc, p.q))
				.project({
					id: d.id,
					rank: g.plainRank(d.doc, p.q),
					rankCd: g.plainRankCd(d.doc, p.q)
				})
		})
	return descOf(repoRoot, [
		{ export: "L", module: "search.schema.ts", value: L },
		{ export: "webQuery", module: "search.schema.ts", value: webQuery },
		{ export: "plainQuery", module: "search.schema.ts", value: plainQuery }
	])
}

/** Every declared SearchConfiguration lowers `g.search`, `g.textDocument`, and all six search functions cleanly. */
export const eachSearchConfigurationLowersToCanonicalDesc = property.exhaust(
	finite((source) => source.draw(element(searchConfigurations))),
	{
		box: "every declared SearchConfiguration from desc.ts (simple, english)",
		check: () => (configuration: SearchConfiguration) =>
			Effect.sync(() => {
				const described = describeSearchSchema(configuration)
				assert.equal(described.kind, "described", "search schema describes with zero refusals")
				if (described.kind !== "described") {
					return
				}
				const input = described.inputs[0]
				assert.ok(input !== undefined, "compile input present")
				const schema = input.description.schemas[0]
				const rel = schema.relations[0]
				assert.ok(rel !== undefined, "base relation present")
				assert.ok(rel.definition.kind === "base", "base relation definition")
				const docAttr = Arr.findFirst(rel.definition.attributes, (a) => a.name === "doc")
				assert.ok(Option.isSome(docAttr), "computed doc attribute present")
				assert.deepEqual(
					docAttr.value,
					{
						name: "doc",
						type: { configuration, kind: "search" },
						writing: {
							expr: {
								args: [
									{ kind: "literal", value: { kind: "text", text: configuration } },
									{ attribute: "body", kind: "field" }
								],
								fn: "textDocument",
								kind: "compute"
							},
							kind: "computed"
						}
					},
					"computed search attribute lowers with configuration literal and field input"
				)
				const webOpt = Arr.findFirst(schema.queries, (q) => q.name === "webQuery")
				const plainOpt = Arr.findFirst(schema.queries, (q) => q.name === "plainQuery")
				assert.ok(Option.isSome(webOpt), "webQuery present")
				assert.ok(Option.isSome(plainOpt), "plainQuery present")
				const web = webOpt.value
				const plain = plainOpt.value
				assert.ok(web.body.kind === "rules", "webQuery lowers to rules")
				assert.ok(plain.body.kind === "rules", "plainQuery lowers to rules")
				assert.deepEqual(
					web.body.arms[0].selection,
					[
						{
							args: [
								{ atom: 0, attribute: "doc", kind: "attribute" },
								{ kind: "param", name: "q" }
							],
							fn: "websearchMatches",
							kind: "compute"
						}
					],
					"websearchMatches selection lowers to compute"
				)
				assert.deepEqual(
					plain.body.arms[0].selection,
					[
						{
							args: [
								{ atom: 0, attribute: "doc", kind: "attribute" },
								{ kind: "param", name: "q" }
							],
							fn: "plainMatches",
							kind: "compute"
						}
					],
					"plainMatches selection lowers to compute"
				)
			}),
		kept: [],
		kills: [],
		needs: {},
		oracle: {
			kind: "specification",
			name: "desc.ts Type search, SearchConfiguration, and ComputeFn"
		},
		situations: []
	}
)
