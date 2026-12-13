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
 * set namespace or descriptor by its old name (`Bits.of`, `bits(R)`), and no member of the pg namespace.
 *
 * The two words a range and a domain were spelt by, span and contract, are retired everywhere grizzle spells anything,
 * the engine's own internals included: no file of the scan, its sources and scripts among them, holds either as any
 * part of any identifier, key, literal, comment or word, nor in its path (retiredWords). A spelling of one that grizzle
 * does not own is no spelling of grizzle's, each by its owner (foreignSpellings): PostgreSQL's spanish text search
 * configuration, Effect's tracer API, and the testing library's labelled region; and the command-line generator's
 * package, whose contract is an OpenAPI document's, holds its own word.
 *
 * A write's relation inputs travel one way, by COPY into their session's stage (write/program/stages.ts): the Bind
 * transport of a write's arrays and every form it took, its chooser, its bounds, its per-transport advice, an input
 * hole's Bind fill and a stage filled from a statement's placeholder (InputTransport, TransportBounds, WriteAdvice,
 * printStagedAdvice, boundArraysOf, PlaceholderAt and the rest of OLD_NAMES past AnyContract), is spelt nowhere again.
 *
 * No delivery, cardinality or value of grizzle's means a value that may be absent (AGENTS.md, "No optional"): the
 * attachment delivery that did, an option, is no literal anywhere the scan reads, in any quote, a document's code span
 * among them (optionalDeliveries), so no source, test or document states it again.
 *
 * A rule's and a row's builder members are their own values', spelt as grizzle spells them now, in every file the scan
 * reads, the engine's own docs included (builderCallsOf): inside a rule's callback, `.rule((r) => …)`, its value is
 * called only by a member a rule holds (ruleMembers, which the typed Rule's keys state, so a member it gains or loses
 * moves the scan with it), never by `r.eq(…)` or `r.param(…)`, which are `Logic.eq(…)` and `param(…)`; and inside a row
 * check's or a selection's callback, `check("Name", R, (row) => …)` or `select(R, (row) => …)`, a row holds its fields
 * alone, so no call is made on it (`row.eq(…)` is `Logic.eq(…)`, `row.charLength(x)` is `Text.charLength(x)`). A
 * program a test builds as a string is held so before tsgo reads it, at the scan's cost, not the population's. A
 * member a generator writes into a program by a substitution, on a rule's parameter or a compute namespace
 * (`r.${fn}(…)`, `Logic.${op}(…)`), is one no scan reads, so no test, benchmark or script spells it but the typed
 * spelling helpers (test/support/spelling.ts), whose member types are the API's own keys (substitutedMembersOf).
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
import * as compute from "#compiler/public/compute.ts"
import type { Rule } from "#compiler/public/query.ts"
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
	"AnyContract",
	"InputTransport",
	"TransportBounds",
	"WriteAdvice",
	"transportAdvice",
	"printStagedAdvice",
	"boundArraysOf",
	"boundSpelling",
	"PlaceholderAt",
	"PlaceholderCut",
	"PlaceholderText",
	"BindFrame",
	"bindFrame",
	"wireTransport",
	"stagingBounds",
	"stagingTarget",
	"readingDifferences"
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
	[regex.as(`\\b(?:${oldNameAlternation})\\b`, "g"), "a name no entry exports"],
	[regex.as(`\\bpg\\.(?:${PG_MEMBERS})\\b`, "g"), "a member of the pg namespace"],
	[regex('\\bpg\\["double precision"\\]', "g"), "a member of the pg namespace"],
	[
		regex.as(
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
const oldCodeSpan = regex.as(`\`(?:${Arr.join(OLD_EXPORTS, "|")})[(<][^\`\\n]*\``, "g")

/** A word that tells a name's history, which a document never tells. */
const history = regex("\\b(?:[Rr]enamed|[Ff]ormerly|[Pp]reviously)\\b", "g")

/** A document's code span, by its text. */
const codeSpan = regex("`([^`\\n]+)`", "g")

const isDocument = (file: string): boolean => Str.endsWith(".md")(file)

/** A module of a package's source, whose user-facing texts the scan reads: its refusals, errors, labels and diagnostics. */
const isSource = (file: string): boolean =>
	regex("^packages/[^/]+/src/.+\\.ts$").test(file) && !Str.endsWith(".d.ts")(file)

/**
 * The old words a text grizzle shows its user may not hold: the set namespace and its descriptor by their old names
 * (`Bits.of`, `bits(R)`), and a member of the pg namespace; bits alone stays a word, as a cidr's host bits are. A range's
 * and a domain's old names are retired from every text, shown or not (retiredWords).
 */
const oldWords = regex.as(`\\bBits\\b|\\bbits\\(|\\bpg\\.(?:${PG_MEMBERS})\\b`, "g")

/**
 * The old names of a range and a domain, as any part of a name or a word, in any case: `span`, `spanKey`, `Contract`,
 * `ContractInfo`, `uncontracted` and `SPAN_RELATIONS` are each one.
 */
const retiredWords = regex("span|contract", "gi")

/** PostgreSQL's text search configuration `spanish`. */
const postgresSpellings = regex("\\b[Ss]panish\\b", "g")

/**
 * Effect's tracer API: its span types read off Tracer, `withSpan`, and a traced span's tag; and the testing library's
 * reading of the spans a tracer holds open, `spansOpenOver`, the one a hung case's report names its place by.
 */
const tracerSpellings = regex(
	'\\bTracer\\.(?:AnySpan|ParentSpan|Span)\\b|\\bwithSpan\\b|_tag === "Span"|\\bspansOpenOver\\b',
	"g"
)

/** The same words in a path, which a match tests once. */
const retiredInPath = regex("span|contract", "i")

/**
 * The spellings of a retired word that grizzle does not own, which retiredWords passes over: each other owner's, and
 * the testing library's labelled region in a module that imports it (labelledRegion).
 */
const foreignSpellings: ReadonlyArray<RegExp> = [postgresSpellings, tracerSpellings]

/** Whether a module imports the testing library's labelled region: `span` among its generators' module's specifiers. */
const importsLabelledRegion = (text: string): boolean =>
	Arr.some(
		Arr.fromIterable(Str.matchAll(imports)(text)),
		(match) =>
			match[2] === "@bjornpagen/testing/gen" &&
			Arr.some(Str.split(match[1] ?? "", ","), (specifier) => Str.trim(specifier) === "span")
	)

/**
 * The testing library's labelled region, @bjornpagen/testing/gen's `span`, as a module that imports it spells it: the
 * specifier, its calls, and the draw's method of the name the module calls or implements.
 */
const labelledRegion = regex("\\bspan(?=[(<])|(?<=, )span(?= \\})|^\tspan,$", "gm")

/** The package whose contract is an OpenAPI document's, its own word (the command-line generator). */
const ownsContract = (file: string): boolean => Str.startsWith("packages/cli-generator/")(file)

/** Where `pattern` matches in `text`: each match's start and end, half-open. */
const extents = (pattern: RegExp, text: string): ReadonlyArray<readonly [number, number]> =>
	Arr.map(Arr.fromIterable(Str.matchAll(pattern)(text)), (match) => {
		const start = match.index ?? 0
		return [start, start + match[0].length] as const
	})

/** The extents of `text` that spell a retired word grizzle does not own (foreignSpellings, labelledRegion). */
const foreignExtents = (text: string): ReadonlyArray<readonly [number, number]> => [
	...Arr.flatMap(foreignSpellings, (pattern) => extents(pattern, text)),
	...(importsLabelledRegion(text) ? extents(labelledRegion, text) : [])
]

/** The retired words `file` holds in its path and in its text, each by its line. */
const retiredWordsOf = (file: string, text: string): ReadonlyArray<string> => {
	if (ownsContract(file)) {
		return []
	}
	const foreign = foreignExtents(text)
	const inPath = retiredInPath.test(file)
		? [`${file}: its path holds a retired word, a range's or a domain's old name`]
		: []
	return [
		...inPath,
		...Arr.flatMap(extents(retiredWords, text), ([start, end]) =>
			Arr.some(foreign, ([from, to]) => from <= start && end <= to)
				? []
				: [
						`${file}:${lineAt(text, start)}: "${Str.slice(start, end)(text)}" is a retired word, a range's old name (span) or a domain's (contract)`
					]
		)
	]
}

/**
 * The banned delivery of a value that may be absent, as a literal in any quote: `"option"`, `'option'` or a template's.
 * An attachment delivers every child or exactly one; a fact a parent may lack is a relation of its own or a variant.
 */
const optionalDelivery = regex("[\"'`]option[\"'`]", "g")

/** The banned delivery `text` states, each by its line (optionalDelivery). */
const optionalDeliveriesOf = (file: string, text: string): ReadonlyArray<string> =>
	Arr.map(
		extents(optionalDelivery, text),
		([start]) =>
			`${file}:${lineAt(text, start)}: states the banned delivery of a value that may be absent, an option`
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

/**
 * The members a rule's value holds, each by name: a record over the typed Rule's string keys, so the list is exactly
 * those keys, every one listed and none more.
 */
const ruleMembers: ReadonlySet<string> = new Set(
	Record.keys({
		match: true,
		where: true,
		find: true,
		interior: true,
		relation: true,
		tokens: true,
		split: true,
		rest: true,
		decodedPath: true,
		resolvedWithin: true,
		splitLast: true,
		srcset: true,
		srcsetTrail: true,
		series: true,
		not: true,
		exists: true,
		allen: true,
		pointIn: true,
		intersection: true,
		difference: true,
		pack: true,
		range: true,
		count: true,
		sum: true,
		mean: true,
		min: true,
		max: true
	} satisfies globalThis.Record<Extract<keyof Rule<unknown>, string>, true>)
)

/** A callback's one parameter, its name captured, an annotation allowed, up to its arrow. */
const callbackParameter = "\\(?\\s*([A-Za-z_$][\\w$]*)\\s*(?::[^)=]*)?\\)?\\s*=>"

/**
 * The builders whose callback is given a rule or a row, each by the opening of its call up to the callback's arrow and
 * which of the callback parameter's members is its own: a rule's are ruleMembers; a row holds only its fields, so none.
 */
const builderCallbacks: ReadonlyArray<readonly [RegExp, string, (member: string) => boolean]> = [
	[
		regex.as(`\\.rule\\(\\s*${callbackParameter}`, "g"),
		"a rule",
		(member) => ruleMembers.has(member)
	],
	[
		regex.as(
			`(?<![\\w$.])(?:check\\(\\s*["'][^"']*["']\\s*,[^(),]*|select\\([^(),]*),\\s*${callbackParameter}`,
			"g"
		),
		"a row",
		() => false
	]
]

/**
 * Where the callback's body that starts at `from` ends: the close of the call it is an argument of, its parentheses
 * counted outside the quoted strings it holds, each of which ends on its own line.
 */
const bodyEnd = (text: string, from: number): number => {
	let depth = 0
	let at = from
	while (at < text.length) {
		const c = text[at]
		if (c === '"' || c === "'") {
			at += 1
			while (at < text.length && text[at] !== c && text[at] !== "\n") {
				at += text[at] === "\\" ? 2 : 1
			}
		} else {
			depth += c === "(" ? 1 : c === ")" ? -1 : 0
			if (depth < 0) {
				return at
			}
		}
		at += 1
	}
	return text.length
}

/** The calls `text` makes on a rule's or a row's callback parameter of a member that value does not hold, each by its line. */
const builderCallsOf = (file: string, text: string): ReadonlyArray<string> =>
	Arr.flatMap(builderCallbacks, ([opening, what, holds]) =>
		Arr.flatMap(Arr.fromIterable(Str.matchAll(opening)(text)), (callback) => {
			const name = callback[1] ?? ""
			const from = (callback.index ?? 0) + callback[0].length
			const body = Str.slice(from, bodyEnd(text, from))(text)
			const calls = regex.as(
				`(?<![\\w$])(?<!(?<!\\.)\\.)${Str.replaceAll("$", "\\$")(name)}\\.([A-Za-z_$][\\w$]*)\\(`,
				"g"
			)
			return Arr.flatMap(Arr.fromIterable(Str.matchAll(calls)(body)), (call) =>
				holds(call[1] ?? "")
					? []
					: [
							`${file}:${lineAt(text, from + (call.index ?? 0))}: "${call[0]}" calls ${what}'s member it does not hold, an old spelling (Logic, param, Text)`
						]
			)
		})
	)

/**
 * The compute entry's namespaces, each by name: its exports that hold members (Logic, Num, Text and the rest), read
 * off the entry itself, so a namespace it gains or loses moves the scan with it.
 */
const computeNamespaces: ReadonlyArray<string> = Arr.flatMap(
	Record.toEntries(compute),
	([name, value]) => (typeof value === "object" ? [name] : [])
)

/**
 * A member a program's text calls on a rule's callback parameter or a compute namespace, written into it by a
 * substitution (`r.${op}(…)`, `Logic.${op}(…)`), whose member no scan can read: a test, benchmark or script builds a
 * program's call only through the typed spelling helpers (test/support/spelling.ts ruleCall, computeCall), so a
 * generator drawing a member the API does not hold is refused where it is written. A package's source writes no
 * program; its refusals name a member they were given (`r.${head.fn}(...) is an aggregate`).
 */
const substitutedMember = regex.as(
	`(?<![\\w$])(?:r|${Arr.join(computeNamespaces, "|")})\\.\\$\\{[^{}]*\\}\\(`,
	"g"
)

/** The calls `text` writes by a substituted member of a rule or a compute namespace, each by its line. */
const substitutedMembersOf = (file: string, text: string): ReadonlyArray<string> =>
	file === "test/support/spelling.ts"
		? []
		: Arr.map(
				Arr.fromIterable(Str.matchAll(substitutedMember)(text)),
				(match) =>
					`${file}:${lineAt(text, match.index ?? 0)}: "${match[0]}" writes a member by substitution, unread by any type (ruleCall, computeCall)`
			)

/** The files of the repository's root the scan reads: its documents, its configurations and its manifest. */
const rootFiles = [
	"README.md",
	"CONTRIBUTING.md",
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
 * The files the scan reads: the documents, the root's configurations and manifest, the tests, the benchmarks, the
 * scripts and the packages' sources and manifests; the scan's own modules apart, and the two scripts that rewrite a
 * consumer's old spellings, the codemod (scripts/dev/star-imports.sh and its plugin) and consumer-dump's restates
 * (scripts/consumer-dump.sh and scripts/consumer-dump/), since spelling them is their job.
 */
const scanned = (file: string): boolean =>
	Arr.contains<string>(rootFiles, file) ||
	(!Arr.some(Str.split(file, "/"), (segment) => Str.startsWith(".")(segment)) &&
		!Str.startsWith("test/unit/dev/old-names.")(file) &&
		!Str.startsWith("scripts/dev/star-imports")(file) &&
		!Str.startsWith("scripts/consumer-dump")(file) &&
		(regex("^(?:test|bench|scripts|packages/cli-generator/test)/.+\\.(?:tsx?|sh)$").test(file) ||
			isSource(file) ||
			regex("^packages/[^/]+/package\\.json$").test(file) ||
			regex("^docs/[^/]+\\.md$").test(file) ||
			file === "packages/grizzle/skills/grizzle/SKILL.md"))

/** The cells of oldNameFiles, minted as a dictionary in its door (test/unit/dev/old-names.dictionary.ts). */
export const oldNameFilesItems = await Effect.forEach(
	["test", "bench", "docs", "packages", "scripts"],
	(dir) =>
		Effect.map(directoryEntries(`${repoRoot}${dir}`), (entries) =>
			Arr.map(entries, (entry) => `${dir}/${entry}`)
		)
).pipe(
	Effect.map((listed) =>
		Arr.sort(Arr.filter([...Arr.flatten(listed), ...rootFiles], scanned), Str.Order)
	),
	Effect.runPromise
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
		const retired = [
			...retiredWordsOf(file, text),
			...optionalDeliveriesOf(file, text),
			...builderCallsOf(file, text)
		]
		if (isSource(file)) {
			return [...oldWordsOf(file, text), ...retired]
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
		return [...spelt, ...imported, ...documented, ...substitutedMembersOf(file, text), ...retired]
	})
