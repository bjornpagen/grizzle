/**
 * What old-names.test.ts reads: every file that may spell grizzle's public API, and the old spellings a file holds.
 *
 * grizzle's API is named as PostgreSQL names its types and concepts, each entry read through its one namespace, and
 * nothing anywhere spells it as it was spelt before (Bjorn's "ZERO of the old syntax"): no member of the pg namespace
 * (`pg.integer`, `pg["double precision"]`, the namespace itself read off an entry), no name that is gone from every
 * entry (Decimal, BytesField, parseDouble, contractParser and the rest of OLD_NAMES), no old name read off an entry's
 * namespace or imported from a public module (`g.bytes`, `{ span } from "@bjornpagen/grizzle"`), no member of the set
 * namespace under its old name (`Bits.of`), and not the contract entry. The scan reads a file's text whole, code, comments and strings alike, so a program a test builds as a string,
 * which tsgo or the codemod compiles, is held as its own module is. A document is held further: no code span opens with
 * an old name, and no line says a public name was renamed, formerly or previously something else, since the reference
 * reads as if each name had always been its own. A package's source is held in what it shows its user, the text of its
 * refusals, errors, labels and diagnostics, its string literals but identifiers and module specifiers: no range by its
 * old name (span), no domain by its (contract), no set namespace or descriptor by theirs (`Bits.of`, `bits(R)`), and no
 * member of the pg namespace.
 */
import * as g from "@bjornpagen/grizzle"
import * as gClient from "@bjornpagen/grizzle/client"
import * as gCompile from "@bjornpagen/grizzle/compile"
import * as gDomain from "@bjornpagen/grizzle/domain"
import * as gDynamic from "@bjornpagen/grizzle/dynamic"
import * as gHttp from "@bjornpagen/grizzle/http"
import * as gRuntime from "@bjornpagen/grizzle/runtime"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Path, Record, String as Str } from "effect"
import { directoryEntries, repoRoot } from "#test/support/files.ts"

/** Names no entry exports any more, each spelt nowhere: a word match anywhere in a file is an old spelling. */
const OLD_NAMES = [
	"Decimal",
	"BytesField",
	"SpanField",
	"BitsField",
	"SpanEndpointLike",
	"SpanWidthOf",
	"bytesMaxLength",
	"decimalText",
	"decimalTextMaxBytes",
	"doubleText",
	"parseDouble",
	"parseDecimal",
	"contractParser",
	"ContractParser",
	"ContractRefused",
	"AnyContract"
] as const

/** Old names that are words too (a text's bytes, a span of lines), old only where they name an export. */
const OLD_EXPORTS = ["pg", "bytes", "span", "bits", "Bits", "Span", "contract", "Contract"] as const

/** The pg namespace's members, which the root exports by their pg_type names now. */
const PG_MEMBERS = Arr.join(
	[
		"smallint",
		"integer",
		"bigint",
		"real",
		"boolean",
		"numeric",
		"money",
		"inet",
		"cidr",
		"vector",
		"tsvector",
		"serial",
		"smallserial",
		"bigserial",
		"uuidv7"
	],
	"|"
)

/** OLD_NAMES as one alternation, a string, which the regexes below read without spelling each name's type. */
const oldNameAlternation: string = Arr.join(OLD_NAMES, "|")

/** The old spellings any scanned file may not hold, each with what it is. */
const spellings: ReadonlyArray<readonly [RegExp, string]> = [
	[regex(`\\b(?:${oldNameAlternation})\\b`, "g"), "a name no entry exports"],
	[regex(`\\bpg\\.(?:${PG_MEMBERS})\\b`, "g"), "a member of the pg namespace"],
	[regex('\\bpg\\["double precision"\\]', "g"), "a member of the pg namespace"],
	[
		regex(
			`\\b(?:g|gRuntime|gCompile|gClient|gDynamic|gHttp|gDomain|Fi|Cp|Sc|Tx)\\.(?:${Arr.join(OLD_EXPORTS, "|")})\\b`,
			"g"
		),
		"an old name read off an entry's namespace"
	],
	[regex("@bjornpagen/grizzle/contract\\b", "g"), "the contract entry, which is the domain entry"],
	[
		regex(
			"\\bBits\\.(?:of|union|intersection|difference|cardinality|subset|disjoint|singleton)\\b",
			"g"
		),
		"a member of the set namespace, which is Bit"
	]
]

/** An import's specifier list and its module. */
const imports = regex("import\\s+(?:type\\s+)?\\{([^}]*)\\}\\s+from\\s+[\"']([^\"']+)[\"']", "g")

/** The modules a name of grizzle's public API is imported from: its entries and the public barrels behind them. */
const publicModule = regex(
	"^(?:#compiler/public/[a-z]+\\.ts|#index\\.ts|@bjornpagen/grizzle(?:/[a-z]+)?)$"
)

/**
 * A document's code span that opens by calling or instantiating an old name, `span(int4)`, `contract<typeof key>()`; an
 * old name read off an entry's namespace, `g.bytes`, is a spelling anywhere, and an old name alone in a code span is the
 * word it is too (`pg`, node-postgres and the pg tier; `span`, the testing library's generator).
 */
const oldCodeSpan = regex(`\`(?:${Arr.join(OLD_EXPORTS, "|")})[(<][^\`\\n]*\``, "g")

/** A word that tells a name's history, which a document never tells. */
const history = regex("\\b(?:[Rr]enamed|[Ff]ormerly|[Pp]reviously)\\b", "g")

/** A document's code span, by its text. */
const codeSpan = regex("`([^`\\n]+)`", "g")

const isDocument = (file: string): boolean => Str.endsWith(".md")(file)

/** A module of a package's source, whose user-facing texts the scan reads: its refusals, errors, labels and diagnostics. */
const isSource = (file: string): boolean =>
	regex("^packages/[^/]+/src/.+\\.ts$").test(file) && !Str.endsWith(".d.ts")(file)

/**
 * The old words a text grizzle shows its user may not hold: a range by its old name (span), a domain by its old name
 * (contract), the set namespace and its descriptor by theirs (`Bits.of`, `bits(R)`), and a member of the pg namespace;
 * bits alone stays a word, as a cidr's host bits are.
 */
const oldWords = regex(
	`\\b(?:[Ss]pans?|[Cc]ontracts?|Bits)\\b|\\bbits\\(|\\bpg\\.(?:${PG_MEMBERS})\\b`,
	"g"
)

/** A literal that is one identifier, a discriminant or a key, which names nothing to a user. */
const identifierText = regex("^[A-Za-z_$][\\w$]*$")

/** The source just before a literal that makes it a module specifier: an import's or an export's `from`, or import(). */
const specifierBefore = regex("(?:\\bfrom|\\bimport\\s*\\(|\\bimport)\\s*$")

/** One stretch of a string literal's static text: a quoted string's body, or a template's text between substitutions. */
interface LiteralText {
	/** Which literal of the module it is a stretch of, counted from 1 in source order. */
	readonly literal: number
	readonly start: number
	readonly text: string
}

/**
 * The static text of every string literal of a module's source, by the literal it is of and where it starts: comments
 * are skipped, and a template's substitutions are read as code, so a literal nested in one is read too. A module of src
 * holds no regex literal (the repository spells a regex as arkregex's `regex("…")`), so a slash outside a comment
 * divides.
 */
const literalTextsOf = (source: string): ReadonlyArray<LiteralText> => {
	const texts: Array<LiteralText> = []
	let literal = 0
	let at = 0
	const quoted = (quote: string): void => {
		literal += 1
		const start = at + 1
		let end = start
		while (end < source.length && source[end] !== quote && source[end] !== "\n") {
			end += source[end] === "\\" ? 2 : 1
		}
		texts.push({ literal, start, text: Str.slice(start, end)(source) })
		at = end + 1
	}
	const template = (): void => {
		literal += 1
		const own = literal
		at += 1
		let start = at
		while (at < source.length) {
			if (source[at] === "\\") {
				at += 2
			} else if (source[at] === "`") {
				texts.push({ literal: own, start, text: Str.slice(start, at)(source) })
				at += 1
				return
			} else if (Str.startsWith("${", at)(source)) {
				texts.push({ literal: own, start, text: Str.slice(start, at)(source) })
				at += 2
				code(true)
				start = at
			} else {
				at += 1
			}
		}
	}
	const code = (inSubstitution: boolean): void => {
		let depth = 0
		while (at < source.length) {
			const c = source[at]
			if (Str.startsWith("//", at)(source)) {
				while (at < source.length && source[at] !== "\n") {
					at += 1
				}
			} else if (Str.startsWith("/*", at)(source)) {
				at += 2
				while (at < source.length && !Str.startsWith("*/", at)(source)) {
					at += 1
				}
				at += 2
			} else if (c === '"' || c === "'") {
				quoted(c)
			} else if (c === "`") {
				template()
			} else if (c === "{") {
				depth += 1
				at += 1
			} else if (c === "}" && inSubstitution && depth === 0) {
				at += 1
				return
			} else {
				depth -= c === "}" ? 1 : 0
				at += 1
			}
		}
	}
	code(false)
	return texts
}

/** The old words a module of src holds in a text it shows its user, each by its line. */
const oldWordsOf = (file: string, text: string): ReadonlyArray<string> => {
	const texts = literalTextsOf(text)
	const shown = Arr.filter(texts, (piece) => {
		const pieces = Arr.filter(texts, (other) => other.literal === piece.literal)
		const whole = Arr.join(
			Arr.map(pieces, (other) => other.text),
			""
		)
		const first = Arr.headNonEmpty(Arr.isReadonlyArrayNonEmpty(pieces) ? pieces : [piece])
		return (
			!(pieces.length === 1 && identifierText.test(whole)) &&
			!specifierBefore.test(Str.slice(Math.max(0, first.start - 40), first.start - 1)(text))
		)
	})
	return Arr.flatMap(shown, (piece) =>
		Arr.map(
			Arr.fromIterable(Str.matchAll(oldWords)(piece.text)),
			(match) =>
				`${file}:${lineAt(text, piece.start + (match.index ?? 0))}: "${match[0]}" is an old word in a text grizzle shows its user`
		)
	)
}

/** The files the scan reads: the documents, the tests, the benchmarks and the packages' sources, the scan's own modules
 * apart. */
const scanned = (file: string): boolean =>
	!Arr.some(Str.split(file, "/"), (segment) => Str.startsWith(".")(segment)) &&
	!Str.startsWith("test/unit/dev/old-names.")(file) &&
	(regex("^(?:test|bench|packages/cli-generator/test)/.+\\.tsx?$").test(file) ||
		isSource(file) ||
		regex("^docs/[^/]+\\.md$").test(file) ||
		Arr.contains(
			["README.md", "CONTRIBUTING.md", "packages/grizzle/skills/grizzle/SKILL.md"],
			file
		))

/** The cells of oldNameFiles, minted as a dictionary in its door (test/unit/dev/old-names.dictionary.ts). */
export const oldNameFilesItems = await Effect.runPromise(
	Effect.map(
		Effect.forEach(["test", "bench", "docs", "packages"], (dir) =>
			Effect.map(directoryEntries(`${repoRoot}${dir}`), (entries) =>
				Arr.map(entries, (entry) => `${dir}/${entry}`)
			)
		),
		(listed) =>
			Arr.sort(
				Arr.filter([...Arr.flatten(listed), "README.md", "CONTRIBUTING.md"], scanned),
				Str.Order
			)
	)
)

/** The names grizzle's entries export, which a document's history words may not stand beside. */
const publicNames: ReadonlySet<string> = new Set([
	...Record.keys(g),
	...Record.keys(gRuntime),
	...Record.keys(gCompile),
	...Record.keys(gClient),
	...Record.keys(gDynamic),
	...Record.keys(gHttp),
	...Record.keys(gDomain)
])

/** The 1-based line of `index` in `text`. */
const lineAt = (text: string, index: number): number =>
	Str.split(Str.slice(0, index)(text), "\n").length

/** The old spellings `file`, read from the checkout at `checkout`, holds, each by its line and what it is. */
export const oldSpellingsOf = (checkout: string, file: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const text = yield* fs.readFileString(path.join(checkout, file))
		if (isSource(file)) {
			return oldWordsOf(file, text)
		}
		const at = (index: number | undefined, what: string, found: string): string =>
			`${file}:${lineAt(text, index ?? 0)}: "${found}" is ${what}`
		const spelt = Arr.flatMap(spellings, ([pattern, what]) =>
			Arr.map(Arr.fromIterable(Str.matchAll(pattern)(text)), (match) =>
				at(match.index, what, match[0])
			)
		)
		const imported = Arr.flatMap(Arr.fromIterable(Str.matchAll(imports)(text)), (match) =>
			publicModule.test(match[2] ?? "")
				? Arr.flatMap(Str.split(match[1] ?? "", ","), (specifier) => {
						const name = Str.trim(Str.replace(regex("^type\\s+"), "")(Str.trim(specifier)))
						const imported = Str.trim(Arr.headNonEmpty(Str.split(name, " as ")))
						return Arr.contains<string>(OLD_EXPORTS, imported)
							? [at(match.index, "an old name imported from a public module", imported)]
							: []
					})
				: []
		)
		const documented = isDocument(file)
			? [
					...Arr.map(Arr.fromIterable(Str.matchAll(oldCodeSpan)(text)), (match) =>
						at(match.index, "a code span of an old name", match[0])
					),
					...Arr.flatMap(Str.split(text, "\n"), (line, i) =>
						Str.matchAll(history)(line).next().done === true ||
						!Arr.some(Arr.fromIterable(Str.matchAll(codeSpan)(line)), (span) =>
							publicNames.has(Arr.headNonEmpty(Str.split(span[1] ?? "", ".")))
						)
							? []
							: [`${file}:${i + 1}: tells a public name's history: ${Str.trim(line)}`]
					)
				]
			: []
		return [...spelt, ...imported, ...documented]
	})
