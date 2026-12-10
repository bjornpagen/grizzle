import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { regex } from "arkregex"
import { Array as Arr, Data, Effect, Option, Predicate, Record } from "effect"
import { isAlias, isScalar, isSeq, LineCounter, parseAllDocuments } from "yaml"
import type {
	Alias,
	Document as YamlDocument,
	ParsedNode,
	Scalar,
	YAMLError,
	YAMLMap,
	YAMLSeq
} from "yaml"
import { isUnsafeNumber, itemMode, memberMode, rootMode } from "#load/numbers.ts"
import type { ValueMode } from "#load/numbers.ts"
import { byteOffset } from "#load/offset.ts"
import { refuse, wholeInput } from "#load/read.ts"
import type { LoadCode, LoadRefusal, Position } from "#load/read.ts"
import type { DocumentUri } from "#model/brands.ts"
import { formatPointer } from "#model/pointer.ts"

/**
 * What the YAML reading refused and where: at a character index into the decoded text where the parser names one, or
 * by its pointer alone.
 */
type Failure =
	| {
			readonly _tag: "atIndex"
			readonly code: LoadCode
			readonly index: number
			readonly pointer: string
	  }
	| { readonly _tag: "atPointer"; readonly code: LoadCode; readonly pointer: string }

/** Where a walk is: still walking, or stopped at its first failure, which later ones never replace. */
type Walked = { readonly _tag: "walking" } | { readonly _tag: "stopped"; readonly failure: Failure }

/**
 * The one throwing seam: `yaml`'s parser, which can throw on pathological input (design 13.1 R7).
 */
class YamlParserFault extends Data.TaggedError("YamlParserFault")<{ readonly cause: unknown }> {}

const jsonTags: ReadonlySet<string> = new Set(
	Arr.map(
		["bool", "float", "int", "map", "null", "seq", "str"],
		(name) => `tag:yaml.org,2002:${name}`
	)
)

/** A scalar JSON holds as it is: a string, a boolean or null; a number is JSON's only when it is finite. */
const isJsonScalar = Predicate.or(
	Predicate.isString,
	Predicate.or(Predicate.isBoolean, Predicate.isNull)
)

/**
 * An anchored node once built: its value, which every alias of it shares, the node, and the modes its subtree has
 * been walked in, since a literal's verdict turns on the mode it is read in (load/numbers.ts) and an alias reads its
 * anchor's subtree in the alias's own.
 */
interface Anchored {
	readonly built: Json
	readonly modes: Set<ValueMode>
	readonly node: ParsedNode
}

interface Walk {
	readonly active: Set<object>
	readonly doc: YamlDocument.Parsed
	readonly memo: Map<object, Anchored>
	readonly path: string[]
	walked: Walked
}

const fail = (walk: Walk, code: LoadCode, node: ParsedNode | null): void => {
	if (walk.walked._tag === "walking") {
		const pointer = formatPointer(walk.path)

		walk.walked = {
			_tag: "stopped",
			failure:
				node === null
					? { _tag: "atPointer", code, pointer }
					: { _tag: "atIndex", code, index: node.range[0], pointer }
		}
	}
}

/** Whether a node's tag, where it states one, is a tag JSON has a value for. */
const hasJsonTag = (node: ParsedNode): boolean => {
	const { tag } = node

	return tag === undefined || jsonTags.has(tag)
}

/** A YAML 1.2 core schema integer in base 16 or 8, which JSON spells in base 10. */
const radixInteger = regex("^0(?:x[0-9a-fA-F]+|o[0-7]+)$", "u")

/** A YAML 1.2 core schema decimal: an optional sign, digits on either side of an optional point, an exponent. */
const decimalNumber = regex(
	"^(?<sign>[-+]?)(?<whole>[0-9]*)(?:\\.(?<fraction>[0-9]*))?(?<exponent>[eE][-+]?[0-9]+)?$",
	"u"
)

/**
 * The JSON number literal a YAML number's source spells, digit for digit: a radix integer in base 10, a decimal with
 * no `+`, a digit before its point and none after a bare one. None for a source no core schema number spells.
 */
const jsonLexeme = (source: string): Option.Option<string> => {
	if (radixInteger.test(source)) {
		return Option.some(BigInt(source).toString())
	}

	return Option.map(Option.fromUndefinedOr(decimalNumber.exec(source)?.groups), (groups) => {
		const fraction = groups.fraction ?? ""
		const whole = groups.whole === "" ? "0" : groups.whole

		return `${groups.sign === "-" ? "-" : ""}${whole}${fraction === "" ? "" : `.${fraction}`}${groups.exponent ?? ""}`
	})
}

/**
 * A number read in `data` mode that its JSON twin would refuse as unsafe (load/numbers.ts): its source spells a
 * literal that does not survive parsing, or no literal the loader can read digit for digit.
 */
const isUnsafeData = (node: Scalar.Parsed, mode: ValueMode): boolean =>
	mode === "data" &&
	Option.match(jsonLexeme(node.source), { onNone: () => true, onSome: isUnsafeNumber })

const scalarOf = (walk: Walk, node: Scalar.Parsed, mode: ValueMode): Json => {
	const { value } = node

	if (!hasJsonTag(node)) {
		fail(walk, "DOC-14/yaml-non-json-tag", node)
	} else if (Predicate.isNumber(value) && !Number.isFinite(value)) {
		fail(walk, "DOC-14/yaml-non-finite", node)
	} else if (Predicate.isNumber(value) && isUnsafeData(node, mode)) {
		fail(walk, "DOC-14/unsafe-integer", node)
	} else if (Predicate.isNumber(value) || isJsonScalar(value)) {
		return value
	} else {
		fail(walk, "DOC-14/yaml-non-json-tag", node)
	}

	return null
}

const keyOf = (walk: Walk, key: ParsedNode | null): string => {
	if (isScalar(key) && Predicate.isString(key.value)) {
		return key.value
	}

	fail(walk, "DOC-14/yaml-non-string-key", key)

	return ""
}

/**
 * An alias's value: its anchor's own. An anchor's subtree is walked once in each mode an alias reads it in, so a
 * literal its anchor's place left unjudged is judged where the alias puts it, as in the JSON twin that copies it there;
 * the value stays the anchor's, never a copy.
 */
const aliasOf = (walk: Walk, node: Alias.Parsed, mode: ValueMode): Json => {
	const target = node.resolve(walk.doc)
	const anchored = target === undefined ? undefined : walk.memo.get(target)

	if (target !== undefined && walk.active.has(target)) {
		fail(walk, "DOC-14/yaml-alias-cycle", node)
	} else if (anchored === undefined) {
		fail(walk, "DOC-14/invalid-yaml", node)
	} else {
		if (!anchored.modes.has(mode)) {
			build(walk, anchored.node, mode)
		}

		return anchored.built
	}

	return null
}

type Child = (node: ParsedNode | null, mode: ValueMode) => Json

const buildSeq = (walk: Walk, node: YAMLSeq.Parsed, mode: ValueMode, child: Child): Json => {
	const items: Json[] = []

	for (const [index, item] of node.items.entries()) {
		walk.path.push(String(index))
		items.push(child(item, itemMode(mode)))
		walk.path.pop()

		if (walk.walked._tag === "stopped") {
			break
		}
	}

	return items
}

const buildMap = (walk: Walk, node: YAMLMap.Parsed, mode: ValueMode, child: Child): Json => {
	const entries: [string, Json][] = []

	for (const pair of node.items) {
		const key = keyOf(walk, pair.key)

		walk.path.push(key)
		entries.push([key, child(pair.value, memberMode(mode, key))])
		walk.path.pop()

		if (walk.walked._tag === "stopped") {
			break
		}
	}

	return Record.fromEntries(entries)
}

const buildCollection = (
	walk: Walk,
	node: YAMLMap.Parsed | YAMLSeq.Parsed,
	mode: ValueMode,
	child: Child
): Json => {
	if (!hasJsonTag(node)) {
		fail(walk, "DOC-14/yaml-non-json-tag", node)

		return null
	}

	return isSeq(node) ? buildSeq(walk, node, mode, child) : buildMap(walk, node, mode, child)
}

/**
 * Builds the JSON value of one node read in `mode`. Anchored nodes are memoized by identity, so an alias shares its
 * target's value and walks it again only in a mode it was not yet walked in, at most once per mode (design 3.1): an
 * alias bomb is as many references to one value, never as many copies.
 */
const build = (walk: Walk, node: ParsedNode | null, mode: ValueMode): Json => {
	if (isAlias(node)) {
		return aliasOf(walk, node, mode)
	}

	if (node === null || walk.walked._tag === "stopped") {
		return null
	}

	const anchored = node.anchor !== undefined

	if (anchored) {
		walk.active.add(node)
	}

	const child: Child = (next, nextMode) => build(walk, next, nextMode)
	const built = isScalar(node)
		? scalarOf(walk, node, mode)
		: buildCollection(walk, node, mode, child)

	if (anchored) {
		walk.active.delete(node)
		const known = walk.memo.get(node)

		if (known === undefined) {
			walk.memo.set(node, { built, modes: new Set([mode]), node })
		} else {
			known.modes.add(mode)
		}
	}

	return built
}

const errorCodes: ReadonlyMap<string, LoadCode> = new Map([
	["DUPLICATE_KEY", "DOC-14/duplicate-key"],
	["NON_STRING_KEY", "DOC-14/yaml-non-string-key"],
	["TAG_RESOLVE_FAILED", "DOC-14/yaml-non-json-tag"]
])

const failureOf = (error: YAMLError): Failure => ({
	code: errorCodes.get(error.code) ?? "DOC-14/invalid-yaml",
	_tag: "atIndex",
	index: error.pos[0],
	pointer: ""
})

type Outcome = { readonly failure: Failure } | { readonly value: Json }

const interpret = (documents: readonly YamlDocument.Parsed[]): Outcome => {
	for (const doc of documents) {
		const problem = doc.errors[0] ?? doc.warnings[0]

		if (problem !== undefined) {
			return { failure: failureOf(problem) }
		}
	}

	const [first, second] = documents

	if (first === undefined) {
		return { failure: { _tag: "atPointer", code: "DOC-14/invalid-yaml", pointer: "" } }
	}

	if (second !== undefined) {
		return {
			failure: {
				code: "DOC-14/yaml-multi-document",
				_tag: "atIndex",
				index: second.range[0],
				pointer: ""
			}
		}
	}

	const walk: Walk = {
		active: new Set(),
		doc: first,
		memo: new Map(),
		path: [],
		walked: { _tag: "walking" }
	}
	const value = build(walk, first.contents, rootMode)

	switch (walk.walked._tag) {
		case "walking":
			return { value }
		case "stopped":
			return { failure: walk.walked.failure }
	}
}

const locate = (
	text: string,
	lineCounter: LineCounter,
	index: number,
	byteBase: number
): Position => {
	const { col, line } = lineCounter.linePos(index)

	return {
		column: col,
		line,
		offset: byteOffset(text, index, byteBase)
	}
}

/**
 * Strict YAML 1.2 (design 3.1): `yaml`'s core schema with unique, string keys and no merge, then a
 * walk that builds the JSON value and refuses what the parser accepts but JSON cannot hold.
 * `byteBase` is the number of bytes before `text` (a byte order mark), so offsets are input
 * offsets.
 */
export const parseStrictYaml = (
	text: string,
	document: DocumentUri,
	byteBase: number
): Effect.Effect<Json, LoadRefusal> => {
	const lineCounter = new LineCounter()

	return Effect.try({
		catch: (cause) => new YamlParserFault({ cause }),
		try: () =>
			parseAllDocuments(text, {
				lineCounter,
				merge: false,
				schema: "core",
				stringKeys: true,
				uniqueKeys: true,
				version: "1.2"
			})
	}).pipe(
		Effect.matchEffect({
			onFailure: () => refuse(document, "DOC-14/invalid-yaml", wholeInput),
			onSuccess: (documents) => {
				const outcome = interpret(documents)

				if ("value" in outcome) {
					return Effect.succeed(outcome.value)
				}

				const { failure } = outcome

				switch (failure._tag) {
					case "atPointer":
						return refuse(document, failure.code, { kind: "unplaced", pointer: failure.pointer })
					case "atIndex":
						return refuse(document, failure.code, {
							kind: "placed",
							pointer: failure.pointer,
							position: locate(text, lineCounter, failure.index, byteBase)
						})
				}
			}
		})
	)
}
