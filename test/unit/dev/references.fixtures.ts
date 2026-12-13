/**
 * What references.test.ts reads: every file that may cite a document, and what a file's citations get wrong.
 *
 * The code is the single source of truth: grizzle keeps no document but README.md and the skill it ships (SKILL.md),
 * besides AGENTS.md, which agents load. A citation of a page of docs/ or of CONTRIBUTING, which grizzle does not
 * keep, points a reader at a rule no file states, so it is refused: the rule stands at its site, in the code it governs.
 *
 * A citation of a kept document names it and one of its headings, `DOC "Heading"`: README or SKILL by its name
 * (README.md, packages/grizzle/skills/grizzle/SKILL.md), and the heading is the text of exactly one of the document's markdown headings, a comment's line
 * breaks and continuation marks read as one space. That is the one spelling: a citation written with `.md` after a
 * document's name, or as a possessive of it before a capitalized title, is refused as another spelling.
 */
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Path, String as Str } from "effect"
import { directoryEntries, repoRoot } from "#test/support/files.ts"

/** The documents cited by name, and their paths in the repository. */
const named: Readonly<Record<string, string>> = {
	README: "README.md",
	SKILL: "packages/grizzle/skills/grizzle/SKILL.md"
}

/** A citation: its document, then its quoted heading, which may wrap across a comment's lines. */
const citation = regex(
	'\\b(README|SKILL)(?:[ \t]|\n[ \t]*(?:\\*|//)?)+"([^"\n]+(?:\n[ \t]*(?:\\*[ \t]*|//[ \t]*)?[^"\n]+)*)"',
	"g"
)

/** The spellings of a citation that are not its one spelling: a document's `.md` name, and a possessive title. */
const otherSpellings = [
	regex('\\b(?:README|SKILL)\\.md\\s+"', "g"),
	regex("\\b(?:README|SKILL)(?:\\.md)?'s\\s+[A-Z]", "g")
] as const

/** A citation of a document grizzle does not keep: a page of docs/, or CONTRIBUTING. */
const unkept = regex("(?<![\\w./])(?:docs/[A-Za-z0-9_./-]+\\.mdx?|CONTRIBUTING(?:\\.md)?)\\b", "g")

/** A heading's line in markdown. */
const headingLine = regex("^#{1,6}[ \t]+(.+?)[ \t]*$", "gm")

/** A heading as a citation spells it: its comment's line breaks and continuation marks one space. */
const unwrapped = (text: string): string =>
	Str.trim(Str.replace(regex("\\s*\n\\s*(?:\\*\\s*|//\\s*)?", "g"), " ")(text))

/** The files of the repository's root that may cite a document: its documents, configurations and manifest. */
const rootFiles = [
	"AGENTS.md",
	"README.md",
	"package.json",
	".fallowrc.json",
	"oxlint.config.ts",
	"oxlint.ast.config.ts",
	"toolchain.config.ts",
	"test.config.ts",
	"pg.config.ts",
	"turbo.json"
] as const

/**
 * Whether a repository path is one whose text may cite a document: grizzle's packages, tests, benchmarks and scripts,
 * its root's documents and configurations; this law's own modules apart.
 */
const cites = (file: string): boolean =>
	Arr.contains<string>(rootFiles, file) ||
	(!Arr.some(
		Str.split(file, "/"),
		(segment) => Str.startsWith(".")(segment) || segment === "node_modules"
	) &&
		!Str.startsWith("test/unit/dev/references.")(file) &&
		regex("\\.(?:ts|mts|cts|tsx|js|mjs|cjs|json|sh|sql|md|yaml)$").test(file))

/** The cells of citingFiles, minted as a dictionary in its door (test/unit/dev/references.dictionary.ts). */
export const citingFilesItems = await Effect.forEach(
	["packages", "test", "bench", "scripts"],
	(dir) =>
		Effect.map(directoryEntries(`${repoRoot}${dir}`), (entries) =>
			Arr.map(entries, (entry) => `${dir}/${entry}`)
		)
).pipe(
	Effect.map((listed) =>
		Arr.sort(Arr.filter([...Arr.flatten(listed), ...rootFiles], cites), Str.Order)
	),
	Effect.runPromise
)

/** The 1-based line of `index` in `text`. */
const lineAt = (text: string, index: number): number =>
	Str.split(Str.slice(0, index)(text), "\n").length

/**
 * What `file`, read from the checkout at `checkout`, gets wrong in its citations: each citation whose document holds
 * no heading of its text or more than one, and each citation of another spelling, by its line.
 */
export const citationProblems = (checkout: string, file: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const text = yield* fs.readFileString(path.join(checkout, file))
		const cited = Arr.map(Arr.fromIterable(Str.matchAll(citation)(text)), (match) => {
			const doc = match[1] ?? ""
			return {
				line: lineAt(text, match.index ?? 0),
				document: named[doc] ?? doc,
				heading: unwrapped(match[2] ?? "")
			}
		})
		const documents = Arr.dedupe(Arr.map(cited, (c) => c.document))
		const read = yield* Effect.forEach(documents, (document) =>
			fs.readFileString(path.join(checkout, document)).pipe(
				Effect.orElseSucceed(() => ""),
				Effect.map(
					(body) =>
						[
							document,
							Arr.map(Arr.fromIterable(Str.matchAll(headingLine)(body)), (match) =>
								Str.trim(match[1] ?? "")
							)
						] as const
				)
			)
		)
		const headings = new Map(read)
		const unresolved = Arr.flatMap(cited, ({ line, document, heading }) => {
			const count = Arr.filter(headings.get(document) ?? [], (h) => h === heading).length
			return count === 1
				? []
				: [
						`${file}:${line}: "${heading}" names ${count} headings of ${document}, where a citation names one`
					]
		})
		const misspelled = Arr.flatMap(otherSpellings, (spelling) =>
			Arr.map(
				Arr.fromIterable(Str.matchAll(spelling)(text)),
				(match) =>
					`${file}:${lineAt(text, match.index ?? 0)}: "${match[0]}" cites a document in another spelling than DOC "Heading"`
			)
		)
		const unkeptCited = Arr.map(
			Arr.fromIterable(Str.matchAll(unkept)(text)),
			(match) =>
				`${file}:${lineAt(text, match.index ?? 0)}: "${match[0]}" cites a document grizzle does not keep; state the rule at its site`
		)
		return [...unresolved, ...misspelled, ...unkeptCited]
	})
