/**
 * Reads across installations, held by the type checker: a publication's attributes are handles of its relation's row,
 * a grant's principals are principal values, and an import's attributes and key handles of the publication's heading,
 * so a wrong attribute or an unknown principal does not type. Each `@ts-expect-error` states a form tsc must refuse (an
 * unused directive is itself an error, so a form that loosens fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

/** A pin of the right form; describing is not run, so no publisher digests it. */
const zeros = "0000000000000000000000000000000000000000000000000000000000000000"

const Item = g.relation("Item", { id: g.int4, title: g.int4, body: g.int4 }, (i) => [i.id])
const Other = g.relation("Other", { note: g.int4 }, (o) => [o.note])
const Web = g.schema("Web", [], [])
const visitor = g.principal("visitor", Web, [], [], [], [], [], [], [], [])

export const items = g.publish("items", Item, (i) => [i.id, i.title])
export const itemsGrant = g.grant(items, [visitor])
export const Qti = g.schema("Qti", [Item, Other], [items])

export const Zone = g.import(
	"Zone",
	{ publication: items, definition: g.pinnedDigest(zeros) },
	(p) => [p.id, p.title],
	(z) => [z.id]
)

export const wrongAttribute = () =>
	g.publish(
		"wrong",
		Item,
		// @ts-expect-error Item has no attribute `nope`: a publication names only its relation's attributes
		(i) => [i.nope]
	)

export const foreignAttribute = () =>
	g.publish(
		"foreign",
		Item,
		// @ts-expect-error `note` is an attribute of Other, not of the published relation Item
		() => [Other.row.note]
	)

export const unknownPrincipal = () =>
	// @ts-expect-error a grant names principal values, never names
	g.grant(items, ["visitor"])

export const noPrincipal = () =>
	// @ts-expect-error a grant offers the publication to at least one principal
	g.grant(items, [])

export const unpublishedAttribute = () =>
	g.import(
		"Body",
		{ publication: items, definition: g.pinnedDigest(zeros) },
		// @ts-expect-error `body` is Item's but not published by items: an import reads only the publication's heading
		(p) => [p.body],
		(z) => [z.id]
	)

export const keyOutsideImport = () =>
	g.import(
		"Narrow",
		{ publication: items, definition: g.pinnedDigest(zeros) },
		(p) => [p.id],
		// @ts-expect-error `title` is published but not imported: the key names the import's own attributes
		(z) => [z.title]
	)

export const relationNotPublication: g.ImportSource<"Item", typeof Item.heading> = {
	// @ts-expect-error an import reads a publication, never another installation's relation itself
	publication: Item,
	definition: g.pinnedDigest(zeros)
}

/** An import is no base relation: no program writes it. */
export const importMode: "imported" = Zone.mode
