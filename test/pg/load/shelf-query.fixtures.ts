/**
 * Shelf's parameter-fed query insert (lane BULK-A, for apply.test.ts's property): `Sent(book, n) → note, sent`, each
 * edition's sending note and the explicit SHA-256 digest of it, inserted not as facts but by a query over the load
 * program's relation parameter `sends`, as qti-pie's load programs insert VersionSent from `sentKeys`; and contained in
 * its edition, a containment whose witness reads the parameter's rows and the editions the same document states, two
 * inputs, which the load records per arm of the per-call statement's refusal site.
 *
 * shelf.fixtures.ts adds `Sent` and its containment in Edition (book, n) to Shelf's base, Sent to its loader's writes, and Sent's insert by a
 * query over `sends` to its one program `load` (the note's digest by Crypto.sha256 in the query), so the per-call program
 * and the loaded one are one ChangeSet; a document's `sends` parameter is `sentRowsOf`. Its faults (`sentFaults`):
 * - `note restated`: a document restates an edition (book, n) another document stated, with another note: the per-call
 *   path refuses it by Sent's primary key law, the earlier note stored (`stored differs` against the store, or, in one
 *   apply, the load's guard over the stage, as the later call meets it);
 * - `unedited send`: a send of an edition no document states (n past the book's editions): refused by the containment
 *   of Sent in Edition, its witness the parameter's row.
 *
 * @module
 */
import { int4, natural, sha256 } from "#compiler/public/fields.ts"
import { relation } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import type { SentFault } from "#test/pg/load/shelf.documents.ts"

/** A sending note: a short text, its digest the key's companion. */
const Note = str.bytes(64)

/** Each edition's sending note and its digest, keyed by the edition. */
export const Sent = relation("Sent", { book: int4, n: natural, note: Note, sent: sha256 }, [
	"book",
	"n"
])

/** The law each send fault is refused by, as the served per-call path reports it. */
export const sentRefusalOf: { readonly [F in SentFault]: string } = {
	"note restated": "the primary key of Sent (its key law), the earlier note stored",
	"unedited send": "the containment of Sent(book, n) in Edition(book, n)"
}
