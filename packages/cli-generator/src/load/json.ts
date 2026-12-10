import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { Array as Arr, Effect, Option, Predicate, Result, String as Str } from "effect"
import { isUnsafeNumber, itemMode, memberMode, rootMode } from "#load/numbers.ts"
import type { ValueMode } from "#load/numbers.ts"
import { byteOffset } from "#load/offset.ts"
import { refuse, wholeInput } from "#load/read.ts"
import type { LoadRefusal, Position } from "#load/read.ts"
import type { DocumentUri } from "#model/brands.ts"
import { isJson } from "#model/json-tree.ts"
import { formatPointer } from "#model/pointer.ts"
import { parseJson } from "#runtime/json.ts"

/**
 * The JSON value of a text, or none where `JSON.parse` refuses it.
 */
const jsonValueOf = (text: string): Option.Option<Json> =>
	parseJson(text).pipe(Result.getSuccess, Option.filter(isJson))

/**
 * The key a raw (still escaped) member name denotes. A key's decoding matters only once
 * `JSON.parse` has accepted the text, so every raw key is then a valid JSON string body; on
 * malformed text the raw spelling stands in.
 */
const unescapeKey = (raw: string): string =>
	parseJson(`"${raw}"`).pipe(
		Result.getSuccess,
		Option.filter(Predicate.isString),
		Option.getOrElse(() => raw)
	)

/** An open object: its mode, its keys so far, whether a key comes next, and the key whose value is being read. */
interface ObjectFrame {
	readonly kind: "object"
	readonly keys: Set<string>
	readonly mode: ValueMode
	expectKey: boolean
	key: string
}

/** An open array: its mode and the index of the item being read. */
interface ArrayFrame {
	readonly kind: "array"
	readonly mode: ValueMode
	index: number
}

type Frame = ArrayFrame | ObjectFrame

interface Finding {
	readonly code: "DOC-14/duplicate-key" | "DOC-14/unsafe-integer"
	readonly index: number
	readonly pointer: string
}

/**
 * The mode of the value read next, by the innermost open frame: the root's where none is open, an array item's, or the
 * value of the member whose key was read.
 */
const valueMode = (frames: readonly Frame[]): ValueMode =>
	Option.match(Arr.last(frames), {
		onNone: () => rootMode,
		onSome: (frame) =>
			frame.kind === "array" ? itemMode(frame.mode) : memberMode(frame.mode, frame.key)
	})

const pointerOf = (frames: readonly Frame[]): string =>
	formatPointer(Arr.map(frames, (frame) => (frame.kind === "array" ? `${frame.index}` : frame.key)))

const stringEnd = (text: string, start: number): number => {
	let end = start + 1

	while (end < text.length && text[end] !== '"') {
		end += text[end] === "\\" ? 2 : 1
	}

	return end
}

const tokenEnd = (text: string, start: number): number => {
	let end = start

	while (end < text.length && !Str.includes(text[end] ?? "")(",:{}[] \t\n\r")) {
		end += 1
	}

	return Math.max(end, start + 1)
}

/** What a scan has met so far: a clean text, or the first finding that refuses it, which later ones never replace. */
type Scanned = { readonly _tag: "clean" } | { readonly _tag: "refused"; readonly finding: Finding }

interface State {
	readonly frames: Frame[]
	readonly text: string
	cursor: number
	scanned: Scanned
}

const record = (state: State, code: Finding["code"], index: number): void => {
	if (state.scanned._tag === "clean") {
		state.scanned = { _tag: "refused", finding: { code, index, pointer: pointerOf(state.frames) } }
	}
}

const open = (state: State, char: "[" | "{"): void => {
	const mode = valueMode(state.frames)

	state.frames.push(
		char === "["
			? { index: 0, kind: "array", mode }
			: { expectKey: true, key: "", keys: new Set(), kind: "object", mode }
	)
	state.cursor += 1
}

const separator = (state: State, char: "," | ":"): void => {
	const top = state.frames.at(-1)

	if (top?.kind === "array" && char === ",") {
		top.index += 1
	} else if (top?.kind === "object") {
		top.expectKey = char === ","
	}

	state.cursor += 1
}

const string = (state: State): void => {
	const top = state.frames.at(-1)
	const end = stringEnd(state.text, state.cursor)

	if (top?.kind === "object" && top.expectKey) {
		const raw = Str.slice(state.cursor + 1, end)(state.text)

		top.key = Str.includes("\\")(raw) ? unescapeKey(raw) : raw

		if (top.keys.has(top.key)) {
			record(state, "DOC-14/duplicate-key", state.cursor)
		}

		top.keys.add(top.key)
	}

	state.cursor = end + 1
}

const token = (state: State): void => {
	const end = tokenEnd(state.text, state.cursor)

	if (
		valueMode(state.frames) === "data" &&
		isUnsafeNumber(Str.slice(state.cursor, end)(state.text))
	) {
		record(state, "DOC-14/unsafe-integer", state.cursor)
	}

	state.cursor = end
}

/**
 * One iterative pass over the text, its own stack of open objects and arrays standing in for recursion, so no nesting
 * the text holds overflows it: the first repeated key, or unsafe integer at a `default`/`enum`/`const` site. It
 * tolerates malformed input; `JSON.parse` judges syntax.
 */
const scan = (text: string): Scanned => {
	const state: State = {
		cursor: 0,
		frames: [],
		scanned: { _tag: "clean" },
		text
	}

	while (state.cursor < text.length) {
		const char = text[state.cursor] ?? ""

		if (char === "{" || char === "[") {
			open(state, char)
		} else if (char === "}" || char === "]") {
			state.frames.pop()
			state.cursor += 1
		} else if (char === "," || char === ":") {
			separator(state, char)
		} else if (char === '"') {
			string(state)
		} else if (Str.includes(char)(" \t\n\r")) {
			state.cursor += 1
		} else {
			token(state)
		}
	}

	return state.scanned
}

const codePointCount = (text: string): number => Arr.fromIterable(text).length

const locate = (text: string, index: number, byteBase: number): Position => {
	const lines = Str.split(Str.slice(0, index)(text), "\n")

	return {
		column: codePointCount(Arr.lastNonEmpty(lines)) + 1,
		line: lines.length,
		offset: byteOffset(text, index, byteBase)
	}
}

/**
 * `JSON.parse` plus a duplicate-key scan over the same text. `byteBase` is the number of bytes
 * before `text` in the input (a byte order mark), so reported offsets are input offsets.
 */
export const parseStrictJson: (
	text: string,
	document: DocumentUri,
	byteBase: number
) => Effect.Effect<Json, LoadRefusal> = Effect.fnUntraced(function* strictJson(
	text: string,
	document: DocumentUri,
	byteBase: number
) {
	const value = yield* Option.match(jsonValueOf(text), {
		onNone: () => refuse(document, "DOC-14/invalid-json", wholeInput),
		onSome: Effect.succeed
	})
	const scanned = scan(text)

	switch (scanned._tag) {
		case "clean":
			return value
		case "refused": {
			const { finding } = scanned

			return yield* refuse(document, finding.code, {
				kind: "placed",
				pointer: finding.pointer,
				position: locate(text, finding.index, byteBase)
			})
		}
	}
})
