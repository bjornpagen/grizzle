/**
 * An MCP App whose built document is not NFC (test/pg/edge/app-bytes.test.ts): metis's Rolldown bundle spells, in its
 * regular expression classes, U+F900 (a CJK compatibility ideograph, NFC U+8C48) and the U+2000 quads (NFC U+2002,
 * U+2003). The document is its bytes, as a build writes them.
 */

import * as g from "@bjornpagen/grizzle/schema"

/** The built document's text, as Rolldown writes it: its class holds code points NFC would rewrite. */
export const bundleText = `<!doctype html><html><body><script>const r = /[${String.fromCodePoint(0xf900)}-${String.fromCodePoint(0xfaff)}${String.fromCodePoint(0x2000)}${String.fromCodePoint(0x2001)}]/u</script></body></html>`

/** The bundle's bytes. */
export const bundle: Uint8Array = new TextEncoder().encode(bundleText)

const Item = g.relation("Item", { id: g.str.bytes(64) }, (i) => [i.id])

export const Shop = g.schema("Shop", [Item], [])

/** Every item. */
export const items = g
	.query("items", Shop)
	.scans(Item)
	.rule((r) => {
		const { i } = r.vars({ i: Item })
		return r.atom(Item, { id: i.id }).project({ id: i.id })
	})

export const viewer = g.principal(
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
export const app = g.loginRole("app", Shop, [viewer], 4, 2_000)

const view = g.appResource(
	"view",
	bundle,
	{ connect: [], resource: [], frame: [], baseUri: [] },
	g.prefersBorder
)

export const door = g.mcp(
	"door",
	Shop,
	"Door",
	"Reads items.",
	g.appsRead,
	[g.tool(items, "Items", g.unconfirmed, g.appView(view, g.forModelAndApp))],
	[],
	[]
)
