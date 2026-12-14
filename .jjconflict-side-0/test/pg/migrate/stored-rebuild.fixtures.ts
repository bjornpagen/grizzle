/** What stored-rebuild.test.ts reads: its two versions, its facts and its space. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { derived, relation, schema, unit } from "#compiler/public/schema.ts"
import type { Version } from "#test/support/install-migrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/**
 * The base: Item(doc, at, n, tag), keyed by the document then the place, in the unit of its document. Kept, a level
 * above it, holds each item's value of at least 0 at its place, a definition local to Document, so the installation
 * stores it in a table of its own (analysis/derived/storage.ts); its condition makes it no copy of Item, which would be
 * live. The second version adds Kept a field, each item's tag, so its table is built again under its new definition's
 * name, and the first version's table stands until publish drops it.
 */
const Item = relation("Item", { doc: int4, at: int4, n: int4, tag: int4 }, ["doc", "at"])

const Document = unit("Document", { doc: int4 }, "keyed")

/** Which version a schema is: Kept as first defined, or rebuilt with each item's tag beside its value. */
type Rebuild = "first" | "rebuilt"

/** What a case reaches: whether the rebuilt Kept's indexes are all its first's, or one of them new besides. */
export const rebuildFeatures = ["every index kept by name", "an index kept and one added"] as const
export type RebuildFeature = (typeof rebuildFeatures)[number]

/** The base under `name`: Item under Document. */
const baseOf = (name: string) => schema(name, [Item], [Document])

/** The first version under `name`: Kept over Item a level above it, each item's value. */
const firstOf = (name: string) => {
	const base = baseOf(name)
	const Kept = derived(
		"Kept",
		query(base).rule((r) => {
			const { doc, at, n, tag } = v(Item, "item")
			return r.match(Item, { doc, at, n, tag }).where(Logic.ge(n, 0)).find({ doc, at, v: n })
		})
	)
	return { top: schema.extend([base], `${name}_t`, [Kept], []), Kept }
}

/** The rebuilt version under `name`: Kept over Item a level above it, each item's value and its tag. */
const rebuiltOf = (name: string) => {
	const base = baseOf(name)
	const Kept = derived(
		"Kept",
		query(base).rule((r) => {
			const { doc, at, n, tag } = v(Item, "item")
			return r
				.match(Item, { doc, at, n, tag })
				.where(Logic.ge(n, 0))
				.find({ doc, at, v: n, t: tag })
		})
	)
	return { top: schema.extend([base], `${name}_t`, [Kept], []), Kept }
}

/**
 * The version of the history at `at` under `name`, its one login serving its programs: `byValue`, the places of
 * document `doc` whose value is `value`, a read of Kept by (doc, v) no key of it serves, so the installation holds an
 * access index on Kept's table for it, of one name at both versions (core/identity.ts accessIndex: the relation and its
 * keys); and, where the case adds one, `byTag`, the places of a document whose tag is `tag`, on the rebuilt Kept alone.
 */
export const versionOf = (name: string, at: Rebuild, feature: RebuildFeature): Version => {
	if (at === "first") {
		const { top, Kept } = firstOf(name)
		const byValue = query(top).rule((r) => {
			const { at: place } = v(Kept, "kept")
			return r
				.match(Kept, { doc: param("doc", int4), at: place, v: param("value", int4) })
				.find({ at: place })
		})
		return { schema: top, logins: [fullWorld(top, { byValue }, []).server] }
	}
	const { top, Kept } = rebuiltOf(name)
	const byValue = query(top).rule((r) => {
		const { at: place, t } = v(Kept, "kept")
		return r
			.match(Kept, { doc: param("doc", int4), at: place, v: param("value", int4), t })
			.find({ at: place })
	})
	if (feature === "every index kept by name") {
		return { schema: top, logins: [fullWorld(top, { byValue }, []).server] }
	}
	const byTag = query(top).rule((r) => {
		const { at: place, v: value } = v(Kept, "kept")
		return r
			.match(Kept, { doc: param("doc", int4), at: place, v: value, t: param("tag", int4) })
			.find({ at: place })
	})
	return { schema: top, logins: [fullWorld(top, { byValue, byTag }, []).server] }
}

/** A case: how many places each of two documents holds before the rebuild, and which indexes the rebuilt Kept has. */
export interface RebuildCase {
	readonly places: number
	readonly feature: RebuildFeature
}

/** The space: no, one or three places a document, each feature. */
export const rebuildGen: Gen<RebuildCase> = (s) => ({
	places: s.draw(element([0, 1, 3])),
	feature: s.draw(element(rebuildFeatures))
})

/** Each of two documents' `places` items, the second's values below 0 at every other place, so Kept holds some of them. */
export const factsOf = (places: number) => ({
	Item: Arr.flatMap([1, 2], (doc) =>
		Array.from({ length: places }, (_, i) => ({
			doc,
			at: i + 1,
			n: doc === 2 && i % 2 === 1 ? -1 : (i + 1) * 10,
			tag: i % 2
		}))
	)
})

/** How many rows Kept holds over `factsOf(places)`: each item whose value is at least 0. */
export const keptRows = (places: number): number =>
	Arr.filter(factsOf(places).Item, (item) => item.n >= 0).length

/** Kept as the rebuilt version declares it under `name`, whose table a case counts. */
export const rebuiltKept = (name: string) => rebuiltOf(name).Kept
