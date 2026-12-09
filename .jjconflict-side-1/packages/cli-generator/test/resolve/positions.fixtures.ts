/**
 * What the properties of positions.test.ts read: documents whose references stand at grammar positions a pointer's
 * text could mistake for others, and what the resolver records of them.
 */

import { element, type FiniteSpace, finite } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect } from "effect"
import { fixedDocumentUri } from "#model/brands.ts"
import { allOfReferrers, resolve } from "#resolve/index.ts"

const entry = fixedDocumentUri("https://example.com/openapi.json")

const member = fixedDocumentUri("https://example.com/items.json")

/**
 * Where a reference to a Path Item stands beside a schema's one `allOf` member reference: a callback named `allOf`
 * whose expression is `0` (its pointer ends in `allOf/0`, as an `allOf` member's does), a path of the entry's `paths`,
 * a webhook, or a component Path Item.
 */
export type PathItemPlace = "a callback named allOf" | "a path" | "a webhook" | "a component"

/** Every place once. */
export const places: FiniteSpace<PathItemPlace> = finite((s) =>
	s.draw(element<PathItemPlace>(["a callback named allOf", "a path", "a webhook", "a component"]))
)

const pathItemRef = { $ref: `${member}#/P` } as const

/** The entry's members beside its one `allOf` schema: the Path Item reference where the place puts it. */
const placed = (place: PathItemPlace) => {
	switch (place) {
		case "a callback named allOf":
			return { components: { callbacks: { allOf: { "0": pathItemRef } } }, paths: {} }
		case "a path":
			return { components: {}, paths: { "/items": pathItemRef } }
		case "a webhook":
			return { components: {}, paths: {}, webhooks: { hook: pathItemRef } }
		case "a component":
			return { components: { pathItems: { Item: pathItemRef } }, paths: {} }
	}
}

/** What the resolver records: each target's `allOf` referrers, and the Path Items of `paths` held elsewhere. */
export type Recorded = Readonly<{
	allOf: ReadonlyArray<readonly [string, ReadonlyArray<string>]>
	elsewhere: ReadonlyArray<string>
}>

/**
 * What the grammar says: the schema's one `allOf` member is its target's only referrer, wherever the Path Item stands;
 * only a path of the entry's `paths` whose reference ends in another document is held elsewhere (PTH-10).
 */
export const expectedOf = (place: PathItemPlace): Recorded => ({
	allOf: [[`${entry}#/components/schemas/B`, ["/components/schemas/A/allOf/0"]]],
	elsewhere: place === "a path" ? ["/paths/~1items"] : []
})

/** The resolver's records over the place's entry and its member. */
export const actualOf = (place: PathItemPlace) =>
	Effect.map(
		Effect.orDie(
			resolve({
				document: entry,
				line: "3.1",
				members: [{ document: member, kind: "fragment", value: { P: { get: { responses: {} } } } }],
				value: (() => {
					const { components, ...rest } = placed(place)
					return {
						...rest,
						components: {
							...components,
							schemas: { A: { allOf: [{ $ref: "#/components/schemas/B" }] }, B: { type: "string" } }
						},
						info: { title: "t", version: "1" },
						openapi: "3.1.2"
					}
				})()
			})
		),
		(resolution): Recorded => ({
			allOf: Arr.map(Arr.fromIterable(allOfReferrers(resolution)), ([target, sites]) => [
				target,
				Arr.map(sites, (site) => site.pointer)
			]),
			elsewhere: Arr.map(resolution.pathItemsElsewhere, (reference) => reference.site.pointer)
		})
	)
