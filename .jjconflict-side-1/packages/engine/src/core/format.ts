/**
 * How every file grizzle writes and reads back records its format, and how one of another format is refused: the member
 * that records it, the files that record one, what a file records as read, and each file's refusal and its fix. The
 * format itself, the number and each file's shape that change at every change of what a file holds, is
 * core/format-version.ts's, which only a file's format reader or writer imports.
 */

/**
 * The member that records a file's format (artifactFormat): a snapshot.json's, a meta.json's, a served file's, a load
 * file's, and the member of an OpenAPI document's root wire (`x-grizzle-wire`).
 */
export const formatKey = "format"

/**
 * The files that record their format: a committed snapshot, by its snapshot.json, a migration folder, by its
 * meta.json, a login's served file, a loaded member's load file (load/served.ts ServedLoad), a login's OpenAPI
 * document, by its root wire, and a login's MCP catalogue.
 */
export const formattedFiles = ["snapshot", "meta", "served", "load", "openapi", "mcp"] as const

/** A file that records its format (formattedFiles). */
export type FormattedFile = (typeof formattedFiles)[number]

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

/**
 * How a load file of another format is put right: write it again. A load file is generate's of the committed snapshot,
 * as a served file is, and no installation holds one, so its format crosses by being written again and carries nothing.
 */
const loadFileFix = "run grizzle generate, which writes the load file again"

/** How an OpenAPI document of another format is put right: write it again, and import the document written. */
const openApiFix =
	"run grizzle generate, which writes the login's OpenAPI document again, and import the document it wrote"

/** How an MCP catalogue of another format is put right: write it again, and import the catalogue written. */
const mcpFix =
	"run grizzle generate, which writes the login's MCP catalogue again, and import the catalogue it wrote"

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
 * no data is purged; a served file, a load file and an OpenAPI document are written again.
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
	load: {
		problem: "the load file records another format than this grizzle's",
		fix: loadFileFix
	},
	openapi: {
		problem: "the OpenAPI document's wire records another format than this grizzle's",
		fix: openApiFix
	},
	mcp: {
		problem: "the MCP catalogue records another format than this grizzle's",
		fix: mcpFix
	}
}

/** What a refused file records of its format, against the format this grizzle reads and writes, in words. */
export const recordedFormatText = (recorded: RecordedFormat, expected: string): string =>
	`${recorded.kind === "none" ? "it records none" : `it records format ${recorded.text}`}, where this grizzle reads and writes format ${expected}`
