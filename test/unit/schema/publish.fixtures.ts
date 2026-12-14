/**
 * Two installations reading across each other in the TypeScript API, and the wire text the engine's bundle cases
 * (test/pg/cli/bundle.test.ts) answer: Qti publishes Item's id and title as `items` to Web's visitor, and Web imports
 * `items` as Zone(id) keyed by id, pinned to the publication's definition.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descVersion } from "@bjornpagen/grizzle-schema/desc"

/** Qti.items' definition digest (Check.Schema.Publication.publicationDigest), the pin a current consumer states. */
export const pinned = "62bf8397d69e5277b89dc54e976d0819aca1ee7695197733088bc1b651e1c26b"

/** Qti's compile input, its spans and emit map empty: Item(id, title) and its publication `items` to Web's visitor. */
export const publisherText =
	'{"description":{"root":"Qti","schemas":[{"bases":[],"claims":[],"constraints":[],"endpoints":[],' +
	'"enumerations":[],"flows":[],"functions":[],"lockGroups":[],"loginRoles":[],"name":"Qti","policies":[],' +
	'"principals":[],"psqlLogins":[],"publications":[{"attributes":["id","title"],"name":"items",' +
	'"recipients":[{"installation":"Web","principal":"visitor"}],"relation":"Item"}],' +
	'"queries":[],"refinements":[],"relations":[{"definition":{"attributes":[{"name":"id","type":{"kind":"int4"},' +
	'"writing":{"kind":"caller"}},{"name":"title","type":{"kind":"int4"},"writing":{"kind":"caller"}}],' +
	'"key":["id"],"kind":"base","writeMode":{"clock":{"kind":"own"},"kind":"insertOnly"}},"name":"Item"}],' +
	'"snapshots":[],"sums":[],"updatePrograms":[],"watches":[]}]},"emit":{"exports":[]},"format":"grizzle.desc",' +
	`"spans":{"files":[],"spans":[]},"version":${descVersion}}`

/** The relation Zone(id int4) keyed by id, imported from Qti's Qti.items pinned to `definition`. */
export const zoneText = (definition: string): string =>
	`{"definition":{"heading":[{"name":"id","type":{"kind":"int4"}}],"key":["id"],"kind":"imported","source":{"definition":"${definition}","installation":"Qti","publication":"items","publicationSchema":"Qti"}},"name":"Zone"}`

/** The two installations' exports, by name. */
export const bundleExports = () => {
	const Item = g.relation("Item", { id: g.int4, title: g.int4 }, (i) => [i.id])
	const items = g
		.publish("items", Item, (i) => [i.id, i.title])
		.to(() => [g.recipient(Web, visitor)])
	const Qti = g.schema("Qti", [Item], [items])
	const Zone = g.import(
		"Zone",
		{ installation: Qti, publication: items, definition: pinned },
		(p) => [p.id],
		(z) => [z.id]
	)
	const Web = g.schema("Web", [Zone], [])
	const zones = g
		.query("zones", Web)
		.scans(Zone)
		.rule((r) => {
			const { z } = r.vars({ z: Zone })
			return r.atom(Zone, { id: z.id }).project({ id: z.id })
		})
	const zone = g
		.query("zone", Web)
		.params({ id: g.int4 })
		.rule((r, p) => r.atom(Zone, { id: p.id }).project({ id: p.id }))
	const visitor = g.principal("visitor", Web, [], [zones, zone], [], [], [])
	return { Qti, Web, zones, zone, visitor }
}
