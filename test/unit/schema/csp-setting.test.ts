/**
 * Deploy-time CSP settings (`g.cspSetting`) on MCP App resources (`g.appResource`):
 *
 * - A `g.cspSetting("mediaOrigin")` entry in any CSP list serializes into that list's `*Settings` set in canonical
 *   v44 JSON and round-trips through `encodeInput` / `decodeInput`.
 * - Literal origin strings serialize identically as bare JSON string arrays (`["https://..."]`) in `connect`,
 *   `resource`, `frame` and `baseUri`.
 * - Mixed literal origins and `g.cspSetting(...)` entries partition cleanly into canonical sorted sets regardless of
 *   input order.
 *
 * Oracle: the specification, `g.cspSetting` and `g.appResource`'s `Csp` wire node (descVersion 44).
 */

import * as g from "@bjornpagen/grizzle-schema"
import { type Csp, descVersion } from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { decodeInput, encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec, String as Str } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = ["setting only", "literal origins only", "mixed origins and settings"] as const
type Case = (typeof cases)[number]

const htmlBytes = new TextEncoder().encode("<!doctype html><html><body>hi</body></html>")

const cspFor = (which: Case): g.CspSources => {
	switch (which) {
		case "setting only":
			return {
				connect: [],
				resource: [g.cspSetting("mediaOrigin")],
				frame: [],
				baseUri: []
			}
		case "literal origins only":
			return {
				connect: ["https://cdn.example.com", "https://api.example.com"],
				resource: ["https://static.example.com"],
				frame: [],
				baseUri: []
			}
		case "mixed origins and settings":
			return {
				connect: [g.cspSetting("apiOrigin"), "https://auth.example.com"],
				resource: [
					g.cspSetting("mediaOrigin"),
					"https://static.example.com",
					g.cspSetting("assetOrigin")
				],
				frame: [g.cspSetting("embedOrigin")],
				baseUri: [g.cspSetting("baseOrigin")]
			}
	}
}

const expectedCsp = (which: Case): Csp => {
	switch (which) {
		case "setting only":
			return {
				baseUri: [],
				baseUriSettings: [],
				connect: [],
				connectSettings: [],
				frame: [],
				frameSettings: [],
				resource: [],
				resourceSettings: ["mediaOrigin"]
			}
		case "literal origins only":
			return {
				baseUri: [],
				baseUriSettings: [],
				connect: ["https://api.example.com", "https://cdn.example.com"],
				connectSettings: [],
				frame: [],
				frameSettings: [],
				resource: ["https://static.example.com"],
				resourceSettings: []
			}
		case "mixed origins and settings":
			return {
				baseUri: [],
				baseUriSettings: ["baseOrigin"],
				connect: ["https://auth.example.com"],
				connectSettings: ["apiOrigin"],
				frame: [],
				frameSettings: ["embedOrigin"],
				resource: ["https://static.example.com"],
				resourceSettings: ["assetOrigin", "mediaOrigin"]
			}
	}
}

const exportsOf = (csp: g.CspSources): Record<string, unknown> => {
	const Item = g.relation("Item", { id: g.str.bytes(64) }, (i) => [i.id])
	const Shop = g.schema("Shop", [Item], [])
	const items = g
		.query("items", Shop)
		.scans(Item)
		.rule((r) => {
			const { i } = r.vars({ i: Item })
			return r.atom(Item, { id: i.id }).project({ id: i.id })
		})
	const viewer = g.principal(
		"viewer",
		Shop,
		[],
		[items],
		[],
		[],
		[],
		[g.policy(Item, g.allTuples)],
		[],
		[]
	)
	const app = g.loginRole("app", Shop, [viewer], 4, 2_000)
	const testView = g.appResource("testView", htmlBytes, csp, g.prefersBorder)
	const door = g.mcp(
		"door",
		Shop,
		"Door",
		"Reads items.",
		g.appsRead,
		[g.tool(items, "Items", g.unconfirmed, g.appView(testView, g.forModelAndApp))],
		[],
		[]
	)
	return { Shop, items, viewer, app, door }
}

export const cspSettingsAndOriginsSerializeCanonically = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (which: Case) =>
			Effect.sync(() => {
				assert.equal(descVersion, 44, "descVersion stays v44")
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries(exportsOf(cspFor(which))), ([name, value]) => ({
						module: "csp.schema.ts",
						export: name,
						value
					}))
				)
				assert.ok(described.kind !== "refused", `${which}: described without refusal`)
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const written = encodeInput(input)
				assert.ok(written.kind === "text", `${which}: canonical JSON written`)
				const decoded = decodeInput(written.text)
				assert.ok(decoded.kind === "decoded", `${which}: canonical JSON reads back`)
				const layer = Option.getOrElse(Arr.head(decoded.input.description.schemas), () =>
					assert.fail("the layer Shop")
				)
				const endpoint = Option.getOrElse(Arr.head(layer.endpoints), () =>
					assert.fail("the MCP endpoint door")
				)
				assert.ok(endpoint.kind === "mcp", "endpoint is MCP")
				const resource = Option.getOrElse(Arr.head(endpoint.resources), () =>
					assert.fail("the app resource testView")
				)
				assert.ok(resource.kind === "app", "resource is an app view")
				assert.deepEqual(resource.csp, expectedCsp(which), `${which}: CSP matches`)
				if (which === "literal origins only") {
					assert.ok(
						Str.includes('"connect":["https://api.example.com","https://cdn.example.com"]')(
							written.text
						),
						"literal origins keep v44 string-array wire spelling"
					)
				}
				if (which === "setting only") {
					assert.ok(
						Str.includes('"resource":[],"resourceSettings":["mediaOrigin"]')(written.text),
						"setting serializes cleanly in resourceSettings"
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "g.cspSetting and Csp wire node (descVersion 44)"
		},
		box: "setting only, literal origins only, and mixed origins with settings",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/program.ts",
				original:
					'\tsettings: entries.flatMap((entry) => (typeof entry === "string" ? [] : [entry.cspSetting]))',
				replacement: "\tsettings: []",
				why: "Dropping g.cspSetting entries leaves every *Settings list empty."
			},
			{
				file: "packages/schema/src/program.ts",
				original:
					'\torigins: entries.flatMap((entry) => (typeof entry === "string" ? [entry] : [])),',
				replacement: "\torigins: [],",
				why: "Dropping string origin literals empties the origin lists."
			}
		]
	}
)
