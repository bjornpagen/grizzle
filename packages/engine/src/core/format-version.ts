/**
 * This grizzle's format, by itself: the number every file it writes records (artifactFormat), what each formatted file
 * holds (recordShapes) and the format each records (formatOf), which change at every change of what a file holds. Only
 * a reader or writer of a file's format imports it; the names every file's format is read by and refused with, which
 * no format change moves, are core/format.ts's.
 */
import type { FormattedFile } from "#compiler/core/format.ts"

/**
 * The format of every file grizzle writes and reads back: a committed snapshot's two files (snapshot.json records it,
 * and the seal manifest.json carries digests under it), a migration folder's meta.json (which records it, and its seal
 * digests the meta under it), a served file and a login's OpenAPI document, by the wire its root carries for a client.
 * What each file holds is its shape, the digest of its type
 * (recordShapes), and the format each file records is this number and that shape (formatOf), so a change of what any
 * of the files holds is a change of this format, made in the same change as its shape's.
 *
 * grizzle reads exactly this format. A file of any other format, or of none, is refused before anything of it is read,
 * never read in part or converted silently, and no command but one reads another format's records: `grizzle generate`
 * crosses a committed snapshot of a format a crossing reads (core/crossing.ts crossings), the one step that reads it,
 * stepping its record to this format and drafting from it the migration that carries the installation and its data,
 * which `grizzle migrate` applies and the ledger records. A change of what a committed snapshot holds adds, in the same
 * change, the crossing from the format it leaves (core/crossing.ts), and the cutover's ruling holds every such crossing
 * to the migration fuzzers: an installation holding data is crossed, never purged. A format no crossing reads is a newer
 * grizzle's or one before the cutover (formatRefusal); a served file and an OpenAPI document are written again by
 * `grizzle generate`.
 *
 * @formatConstant grizzle's artifact format: 14
 */
export const artifactFormat = 14

/**
 * The shape of what each file grizzle reads back holds: the SHA-256 digest of the structure of its type, a committed
 * snapshot's its two files as they lie (deploy/snapshot/types.ts SnapshotLayout), each member in the file that holds it,
 * the record's, the derived runtime facts snapshot.json records beside it and the report manifest.json records, all
 * under its seal, a meta.json's the
 * meta it seals (deploy/render/folder.ts MigrationMeta), a served file's served/forms.ts ServedFile, an OpenAPI
 * document's the wire its root carries for a client (live/document.ts DocumentWire), an MCP catalogue's
 * live/catalogue.ts McpCatalogue, every object, member and
 * statement kind it holds resolved, names, comments and order aside (test/support/record-shape.ts recordShapesOf, which
 * the unit test record-shape.test.ts holds these to). A kind of
 * object a snapshot may hold is one of its type's members, so the shape digests the roster of them, and a kind's
 * removal is a change of this format. A change of
 * what a file holds changes its shape in the same change, under this format's number: so a file written under another
 * shape is refused by its format (formatOf) before any reader meets a member it has no reading of, where a file of one
 * format's number was read whatever shape it held, and a read could fail inside grizzle (qti-pie's pantry, drafted at
 * d76a61066 before a declared statistic recorded its dependencies, failed `grizzle check` at 8b75446f4 reading one:
 * TypeError: Cannot read properties of undefined (reading 'map')). A snapshot's shape at 07be658d was its record's
 * alone (DeploySnapshot), which reaches none of the derived facts, so a change of one changed no format, and a served
 * compile read a snapshot.json written before it as holding the new fact (the shell's adapter/served/compile.ts reads
 * `derived.borrows`). A meta.json recorded no format before format 11, so one of any grizzle was read as this one's
 * whenever its seal held: a loss recorded with the `kind` its losses carried before 823e7e2d (render/folder.ts
 * MetaLosses) was read as this grizzle's loss.
 *
 * @formatConstant each file's shape: the digest of its type, by test/support/record-shape.ts
 */
export const recordShapes: { readonly [F in FormattedFile]: string } = {
	snapshot: "0796beb2e4d732baee908d59a710c9095dc56465703c2d56c747383c5e1db62d",
	meta: "63b5fde77202bd8e906d31f65a3b9b12ad4a1e58626a989a6eb3b45091cf6cd5",
	served: "c6c4dc0f7b018be67a3c88044580a644b202c3f620753b68c1a740b9a73b1787",
	load: "76864b1f7a971773eabd69dacc317462ad2a6f5729a855f584df7f7b819ecac6",
	openapi: "3e3e2a4de40437f3af3f9760e66d5049e9b25fdc863fe7eec390bf9be8b99b99",
	mcp: "349980ead415c5304916838276e6e322f7733cf7c80952b2e7c196302b790a91"
}

/**
 * The format each formatted file records: this grizzle's format and its shape (recordShapes), `<format>:<shape>`. A
 * committed snapshot's seal digests what both its files hold under it (deploy/snapshot/read.ts snapshotSeal), and a
 * meta.json's its meta (deploy/render/folder.ts metaSeal).
 */
export const formatOf: { readonly [F in FormattedFile]: string } = {
	snapshot: `${artifactFormat}:${recordShapes.snapshot}`,
	meta: `${artifactFormat}:${recordShapes.meta}`,
	served: `${artifactFormat}:${recordShapes.served}`,
	load: `${artifactFormat}:${recordShapes.load}`,
	openapi: `${artifactFormat}:${recordShapes.openapi}`,
	mcp: `${artifactFormat}:${recordShapes.mcp}`
}
