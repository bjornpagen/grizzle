/**
 * Every description the repository embeds, found by the description's own format marker, never by a file's extension:
 * a .desc fixture, a request or response fixture (.json, .jsonl) that holds one inside, a description an Idris test
 * writes as an escaped string, a TypeScript fixture that spells one out. Each found description states its format
 * version as the first `version` member after its marker, at the marker's own escaping (`"version":N` in JSON,
 * `\"version\":N` inside a string literal); one with no such literal before the next marker is written by code
 * (encodeInput, descVersion) and states no version of its own.
 *
 * One finder, read by test/unit/dev/desc-canonical.test.ts (every embedded description at the compiler's format
 * version) and by every lane's crossing of a Desc bump (scripts/dev/desc-embeds.ts lists the files a crossing must
 * carry), so no bump can leave an embedded description behind unnoticed.
 */
import { regex } from "arkregex"
import { Array as Arr, Number as Num, Option, Order, Result, String as Str } from "effect"

/** The two spellings of a description's format marker: JSON's own, and inside a string literal, escaped. */
const markers = [
	{ marker: '"format":"grizzle.desc"', version: regex('"version":(\\d+)') },
	{ marker: '\\"format\\":\\"grizzle.desc\\"', version: regex('\\\\"version\\\\":(\\d+)') }
] as const

/** A marker of either escaping, at its offset in a text. */
type Start = Readonly<{ at: number; m: (typeof markers)[number] }>

/** One embedded description: the line of its format marker (1-based) and the version it states. */
export type Embedded = Readonly<{ line: number; version: number }>

/** The 1-based line of a text's offset. */
const lineOf = (text: string, offset: number): number =>
	Str.split(Str.slice(0, offset)(text), "\n").length

/** Every offset at which `needle` starts in `text`, in order: the text split at it, each piece's end. */
const offsetsOf = (text: string, needle: string): ReadonlyArray<number> =>
	Arr.drop(
		Arr.scan(
			Arr.dropRight(Str.split(text, needle), 1),
			-needle.length,
			(at, piece) => at + needle.length + piece.length
		),
		1
	)

/**
 * Every description a text embeds that states its version: each format marker, at either escaping, with the first
 * version member of the same escaping after it and before the next marker of any escaping.
 */
export const embeddedDescriptions = (text: string): ReadonlyArray<Embedded> => {
	const starts: ReadonlyArray<Start> = Arr.sort(
		Arr.flatMap(markers, (m) => Arr.map(offsetsOf(text, m.marker), (at) => ({ at, m }))),
		Order.mapInput(Num.Order, (s: Start) => s.at)
	)
	return Arr.filterMap(starts, ({ at, m }, i) => {
		const next = Arr.get(starts, i + 1).pipe(
			Option.map((n) => n.at),
			Option.getOrElse(() => text.length)
		)
		const found = m.version.exec(Str.slice(at + m.marker.length, next)(text))
		return found === null
			? Result.failVoid
			: Result.succeed({ line: lineOf(text, at), version: Number(found[1]) })
	})
}

/**
 * Whether a text is a description written bare, its format and version unstated: a canonical description's text (its
 * first member `root`) as the whole of a file. A committed description is written beside its format and version
 * (Grizzle.Desc.Encode.encodeVersionedDesc, the counterparts' writers), so a bump's crossing finds it; a bare one is
 * refused by its finder, never passed over.
 */
export const isBareDescription = (text: string): boolean =>
	Str.startsWith('{"root":')(Str.trimStart(text))

/** The format version the compiler reads, from Grizzle.Desc.Ast's text (its line `formatVersion = N`). */
export const formatVersionOf = (astText: string): Option.Option<number> =>
	Arr.findFirst(Str.split(astText, "\n"), Str.startsWith("formatVersion = ")).pipe(
		Option.map((line) => Number(Str.slice("formatVersion = ".length)(line)))
	)

/** Whether a path is one the finder reads: a tracked source or fixture, outside a build and a dependency directory. */
export const isSearched = (file: string): boolean =>
	!regex("(^|/)(build|node_modules|\\.git|types|targets)/").test(file) &&
	regex("\\.(desc|json|jsonl|idr|ts|sh)$").test(file)

/** The directories of the repository the finder reads, from its root. */
export const searchedRoots: ReadonlyArray<string> = ["compiler", "test", "packages", "scripts"]
