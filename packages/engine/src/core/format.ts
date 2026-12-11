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
 * The member that records a file's format (artifactFormat): a snapshot.json's, a meta.json's, a served file's, and the
 * member of an OpenAPI document's root wire (`x-grizzle-wire`).
 */
export const formatKey = "format"

/**
 * The files that record their format: a committed snapshot, by its snapshot.json, a migration folder, by its
 * meta.json, a login's served file, and a login's OpenAPI document, by its root wire.
 */
export const formattedFiles = ["snapshot", "meta", "served", "openapi"] as const

/** A file that records its format (formattedFiles). */
export type FormattedFile = (typeof formattedFiles)[number]

/**
 * The shape of what each file grizzle reads back holds: the SHA-256 digest of the structure of its type, a committed
 * snapshot's its two files as they lie (deploy/snapshot/types.ts SnapshotLayout), each member in the file that holds it,
 * the record's, the derived runtime facts snapshot.json records beside it and the report manifest.json records, all
 * under its seal, a meta.json's the
 * meta it seals (deploy/render/folder.ts MigrationMeta), a served file's served/forms.ts ServedFile, an OpenAPI
 * document's the wire its root carries for a client (live/document.ts DocumentWire), every object, member and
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
	snapshot: "b18e7ae647cec8c833427eb1c4d8022c82d96c2fdd5b18495d0b826c0422bd52",
	meta: "63b5fde77202bd8e906d31f65a3b9b12ad4a1e58626a989a6eb3b45091cf6cd5",
	served: "c597f37592550cb7438b5df0f6c1eba54a3736d0572b5347ab906c88b621b5bb",
	openapi: "5bf4a5a38709a0a2a18b81b87a1aa0747d5cd60762ae7f6899357be174b34518"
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
	openapi: `${artifactFormat}:${recordShapes.openapi}`
}

/**
 * What a file records of its format, as read and never trusted: none, where it holds no format member, or a value, by
 * its JSON text (`0`, `2`, any value a hand edit left there).
 */
export type RecordedFormat =
	| Readonly<{ kind: "none" }>
	| Readonly<{ kind: "recorded"; text: string }>

/** What a file's format member holds, as RecordedFormat reads it: undefined where the file holds no such member. */
export const recordedFormat = (value: unknown): RecordedFormat =>
	value === undefined ? { kind: "none" } : { kind: "recorded", text: JSON.stringify(value) }

/** How a served file of another format is put right, which a served file out of date shares: write it again. */
export const servedFileFix = "run grizzle generate, which writes the served file again"

/** How an OpenAPI document of another format is put right: write it again, and import the document written. */
const openApiFix =
	"run grizzle generate, which writes the login's OpenAPI document again, and import the document it wrote"

/** What a format this grizzle neither reads nor crosses is: a newer grizzle's, or one before the cutover; and the one
 * remedy for an installation that holds no data. */
const notCrossed =
	"a format this grizzle neither writes nor crosses was written by a newer grizzle, or by one before the cutover: run the grizzle that wrote it; an installation that holds no data may be purged and regenerated instead (grizzle uninstall at the pin that wrote it, its migrations directory emptied, grizzle generate, grizzle migrate), and one that holds data never is"

/** How a committed snapshot of another format is put right: crossed, where this grizzle crosses its format. */
const crossOrRun = `if this grizzle crosses the format it records, run grizzle generate, which crosses the committed snapshot to this grizzle's format and drafts the migration that carries the installation and its data, then grizzle migrate; ${notCrossed}`
/**
 * Each formatted file's refusal of a format other than this grizzle's, and its fix: the one text every formatted
 * file's envelope refuses by (core/formatted.ts formattedValue), an OpenAPI document's among them (packages/openapi
 * document.ts documentWire), and the command line prints (the shell's cli/refusals.ts): a committed snapshot of a
 * format a crossing reads is crossed by `grizzle generate`; a meta.json's format no crossing steps; a format this
 * grizzle neither writes nor crosses is a newer grizzle's or one before the cutover, and only an installation holding
 * no data is purged; a served file and an OpenAPI document are written again.
 */
export const formatRefusal: {
	readonly [F in FormattedFile]: Readonly<{ problem: string; fix: string }>
} = {
	snapshot: {
		problem: "snapshot.json records another format than this grizzle's",
		fix: crossOrRun
	},
	meta: {
		problem: "meta.json records another format than this grizzle's",
		fix: notCrossed
	},
	served: {
		problem: "the served file records another format than this grizzle's",
		fix: servedFileFix
	},
	openapi: {
		problem: "the OpenAPI document's wire records another format than this grizzle's",
		fix: openApiFix
	}
}

/** What a refused file records of its format, against the format this grizzle reads and writes, in words. */
export const recordedFormatText = (recorded: RecordedFormat, expected: string): string =>
	`${recorded.kind === "none" ? "it records none" : `it records format ${recorded.text}`}, where this grizzle reads and writes format ${expected}`
