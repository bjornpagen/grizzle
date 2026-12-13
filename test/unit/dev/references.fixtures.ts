/**
 * What references.test.ts reads: every file of grizzle's own that may cite a document, and the citations of documents
 * grizzle does not keep.
 *
 * The code is the single source of truth: grizzle keeps no document but README.md, besides AGENTS.md (the agents'
 * contract) and the agent skills. A citation of a page of docs/ or of CONTRIBUTING points a reader at a rule no file
 * states, so a rule a comment needs stands at its site, in the code it governs, and no file cites another document.
 */
import { regex } from "arkregex"
import { Array as Arr, Effect, String as Str } from "effect"
import {
	directoryEntries,
	directoryNames,
	fileText,
	isDirectory,
	joinPath,
	repoRoot
} from "#test/support/files.ts"

/** A citation of a document grizzle does not keep: a page of docs/, or CONTRIBUTING. */
const unkept = regex("(?<![\\w./])(?:docs/[A-Za-z0-9_./-]+\\.mdx?|CONTRIBUTING(?:\\.md)?)\\b", "g")

/** Whether a repository path is grizzle's own text: its sources, tests, scripts, compiler and root files. */
const cites = (file: string): boolean =>
	!Arr.some(
		Str.split(file, "/"),
		(segment) => Str.startsWith(".")(segment) || segment === "node_modules"
	) &&
	!regex("^test/unit/dev/references\\.").test(file) &&
	regex("\\.(ts|mts|cts|js|mjs|cjs|json|sh|idr|ipkg|sql|md|yaml)$").test(file)

/** The cells of citingFiles, minted as a dictionary in its door (test/unit/dev/references.dictionary.ts). */
export const citingFilesItems = await Effect.forEach(
	["packages", "test", "scripts", "compiler"],
	(dir) =>
		Effect.map(directoryEntries(`${repoRoot}${dir}`), (entries) =>
			Arr.map(entries, (entry) => `${dir}/${entry}`)
		)
).pipe(
	Effect.map((listed) =>
		Arr.sort(
			Arr.filter(
				[
					...Arr.flatten(listed),
					"AGENTS.md",
					"README.md",
					"package.json",
					"turbo.json",
					"oxlint.config.ts",
					"test.config.ts",
					"toolchain.config.ts",
					"pg.config.ts"
				],
				cites
			),
			Str.Order
		)
	),
	Effect.runPromise
)

/** The 1-based line of `index` in `text`. */
const lineAt = (text: string, index: number): number =>
	Str.split(Str.slice(0, index)(text), "\n").length

/** Each citation of a document grizzle does not keep in the file at `file` of the checkout at `checkout`, by its line. */
export const citationProblems = (checkout: string, file: string) =>
	Effect.map(fileText(joinPath(checkout, file)), (text) =>
		Arr.map(
			Arr.fromIterable(Str.matchAll(unkept)(text)),
			(match) =>
				`${file}:${lineAt(text, match.index ?? 0)}: "${match[0]}" cites a document grizzle does not keep; state the rule at its site`
		)
	)

/**
 * Whether a prose file is one grizzle keeps: the README, AGENTS.md (the agents' contract), an agent skill, an upstream
 * patch draft, the research archive, or a test's fixture read as data.
 */
export const keptProse = (file: string): boolean =>
	regex(
		"^(?:README\\.md|AGENTS\\.md)$|^\\.(?:agents|claude|cursor)/skills/|^packages/[^/]+/skills/|^(?:upstream|vendor|research)/|(?:^|/)fixtures?/"
	).test(file)

/** Whether a repository path is a prose file: markdown or plain text, outside build outputs and installed packages. */
const isProse = (file: string): boolean =>
	!Arr.some(Str.split(file, "/"), (segment) =>
		Arr.contains(["node_modules", "build", ".turbo", ".git", ".jj", "types"], segment)
	) && regex("\\.(?:md|mdx|txt|rst|adoc)$").test(file)

/** The cells of proseFiles, minted as a dictionary in its door (test/unit/dev/references.dictionary.ts). */
export const proseFilesItems = await Effect.flatMap(directoryNames(repoRoot), (names) =>
	Effect.map(
		Effect.forEach(
			Arr.filter(
				names,
				(name) =>
					!Arr.contains(["node_modules", ".git", ".jj", "vendor", "upstream", "research"], name)
			),
			(name) =>
				Effect.flatMap(isDirectory(`${repoRoot}${name}`), (directory) =>
					directory
						? Effect.map(directoryEntries(`${repoRoot}${name}`), (entries) =>
								Arr.map(entries, (entry) => `${name}/${entry}`)
							)
						: Effect.succeed([name])
				)
		),
		(listed) => Arr.sort(Arr.filter(Arr.flatten(listed), isProse), Str.Order)
	)
).pipe(Effect.runPromise)
