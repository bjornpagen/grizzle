/**
 * The oracle's MCP contracts (packages/oracle/src/contracts.ts): a reference catalogue is decoded by its shape before
 * any probe is drawn from it.
 *
 * - Property: a catalogue of the reference's shape (v1's live/catalogue.ts McpCatalogue: its login and its tools at its
 *   top) decodes with every tool, and a catalogue of no tool member, of an empty one, of no login, or a tool of no
 *   input schema is refused, so no run passes having called no tool of a door. Oracle: the specification, v1's
 *   McpCatalogue.
 *
 * Features: none.
 */

import { catalogueOf } from "@bjornpagen/grizzle-oracle/contracts"
import { parseJson } from "@bjornpagen/grizzle-oracle/json"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"

const shapes = ["whole", "no tools member", "no tool", "no login", "a tool of no schema"] as const
type Shape = (typeof shapes)[number]

const tool = (name: string): string =>
	`{"name":"${name}","title":"t","description":"d","inputSchema":{"type":"object"},"outputSchema":{"type":"object"}}`

const documents: Readonly<Record<Shape, string>> = {
	whole: `{"format":"grizzle.mcp","login":"app","tools":[${tool("a")},${tool("b")}]}`,
	"no tools member": `{"format":"grizzle.mcp","login":"app","endpoints":[{"tools":[${tool("a")}]}]}`,
	"no tool": `{"format":"grizzle.mcp","login":"app","tools":[]}`,
	"no login": `{"format":"grizzle.mcp","tools":[${tool("a")}]}`,
	"a tool of no schema": `{"format":"grizzle.mcp","login":"app","tools":[{"name":"a"}]}`
}

/** A catalogue decodes with every tool where it is one; every other shape is refused, never a door of nothing. */
export const aCatalogueOfNoToolIsRefused = property.exhaust(
	finite((source) => source.draw(element(shapes))),
	{
		needs: {},
		situations: [],
		check: () => (shape) =>
			Effect.sync(() => {
				const document = Option.getOrThrow(parseJson(documents[shape]))
				const decoded = catalogueOf(document)
				assert.deepEqual(
					decoded.kind === "catalogue"
						? [
								"catalogue",
								decoded.catalogue.login,
								...Arr.map(decoded.catalogue.tools, (t) => t.name)
							]
						: ["refused"],
					shape === "whole" ? ["catalogue", "app", "a", "b"] : ["refused"],
					"the catalogue's decoding"
				)
			}),
		show: (shape) => shape,
		oracle: { kind: "specification", name: "v1's live/catalogue.ts McpCatalogue" },
		box: "a whole catalogue, and one of no tools member, no tool, no login, a tool of no schema",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/contracts.ts",
				original: 'member(document, "tools")',
				replacement: 'member(document, "endpoints")',
				why: "The oracle reads a door's tools where the reference's catalogue states none, so every reference catalogue is refused or, read leniently, probes no tool and the run compares nothing."
			},
			{
				file: "packages/oracle/src/contracts.ts",
				original:
					'\t\t? { kind: "refused", why: "no tool: an MCP door the oracle would call no tool of" }',
				replacement:
					'\t\t? { kind: "catalogue", catalogue: { login, tools: [{ name: "", inputSchema: document }], document } }',
				why: "A door of no tool decodes, so a run over it passes having called no tool."
			}
		]
	}
)
