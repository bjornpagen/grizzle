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
	`{"definition":{"heading":[{"name":"id","type":{"kind":"int4"}}],"key":["id"],"kind":"imported","source":{"definition":{"digest":"${definition}","kind":"pinnedDigest"},"installation":"Qti","publication":"items","publicationSchema":"Qti"}},"name":"Zone"}`

/** The two installations' exports, by name. */
export const bundleExports = () => {
	const Item = g.relation("Item", { id: g.int4, title: g.int4 }, (i) => [i.id])
	const items = g.publish("items", Item, (i) => [i.id, i.title])
	const Qti = g.schema("Qti", [Item], [items])
	const Zone = g.import(
		"Zone",
		{ publication: items, definition: g.pinnedDigest(pinned) },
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
	const visitor = g.principal("visitor", Web, [], [zones, zone], [], [], [], [], [], [])
	const web = g.loginRole("web", Web, [visitor], 4, 1000)
	const itemsGrant = g.grant(items, [visitor])
	return { Qti, Web, zones, zone, visitor, web, itemsGrant }
}

/**
 * Two installations reading a publication of a derived relation: Pdb publishes BookAuthor, each book with its author's
 * name (a join of Book and Author), as `bookAuthors` to Cdb's reader, and Cdb imports it as Shelf, read whole by the
 * reader's declared scan `shelves`. `definition` is the pin Cdb states.
 */
export const derivedBundleExports = (definition: string) => {
	const Author = g.relation("Author", { id: g.int4, name: g.int4 }, (a) => [a.id])
	const Book = g.relation("Book", { id: g.int4, author: g.int4 }, (b) => [b.id])
	const BookAuthor = g.derivedRelationKeyed(
		"BookAuthor",
		(r) => {
			const { b, a } = r.vars({ b: Book, a: Author })
			return r
				.atom(Book, { id: b.id, author: b.author })
				.atom(Author, { id: b.author, name: a.name })
				.project({ book: b.id, name: a.name })
		},
		(t) => [t.book]
	)
	const bookAuthors = g.publish("bookAuthors", BookAuthor, (t) => [t.book, t.name])
	const Pdb = g.schema("Pdb", [Author, Book, BookAuthor], [bookAuthors])
	const Shelf = g.import(
		"Shelf",
		{ publication: bookAuthors, definition: g.pinnedDigest(definition) },
		(p) => [p.book, p.name],
		(s) => [s.book]
	)
	const Cdb = g.schema("Cdb", [Shelf], [])
	const shelves = g
		.query("shelves", Cdb)
		.scans(Shelf)
		.rule((r) => {
			const { s } = r.vars({ s: Shelf })
			return r.atom(Shelf, { book: s.book, name: s.name }).project({ book: s.book, name: s.name })
		})
	const reader = g.principal("reader", Cdb, [], [shelves], [], [], [], [], [], [])
	const cdb = g.loginRole("cdb", Cdb, [reader], 4, 1000)
	const bookAuthorsGrant = g.grant(bookAuthors, [reader])
	return { Pdb, Cdb, shelves, reader, cdb, bookAuthorsGrant }
}
