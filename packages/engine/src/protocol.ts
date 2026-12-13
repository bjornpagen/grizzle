/**
 * The engine's protocol texts (docs/engine.md "2. The request", "3. The answer"): canonical JSON read through
 * grizzle-text's strict reader and writer, and the answer line read: exactly one canonical JSON text of the answer
 * format, checked by writing what was parsed back in its one form and requiring the same text, then narrowed member by
 * member to the closed Answer. Anything else is the engine's fault, never the author's.
 */

import {
	canonicalJson,
	compareCodePoints,
	type Json,
	readJson,
	writeJson
} from "@bjornpagen/grizzle-text/json"

/** One schema module's generated pair. */
export interface ModuleOutput {
	readonly module: string
	readonly js: string
	readonly dts: string
}

export const documentKinds = ["mcp", "openapi"] as const
export type DocumentKind = (typeof documentKinds)[number]

/** One document of an installation's login. */
export interface Document {
	readonly kind: DocumentKind
	readonly root: string
	readonly name: string
	readonly text: string
}

/** One of the author's mistakes, at a node of an installation's desc. */
export interface EngineRefusal {
	readonly code: string
	readonly root: string
	readonly node: number
	readonly message: string
}

export type Answer =
	| {
			readonly kind: "generated"
			readonly modules: ReadonlyArray<ModuleOutput>
			readonly documents: ReadonlyArray<Document>
	  }
	| {
			readonly kind: "refused"
			readonly refusals: readonly [EngineRefusal, ...Array<EngineRefusal>]
	  }
	| {
			readonly kind: "unreadable"
			readonly code: "GZ0001" | "GZ0002"
			readonly path: string
			readonly message: string
	  }
	| { readonly kind: "ice"; readonly message: string }

export type Read<A> =
	| { readonly kind: "read"; readonly value: A }
	| { readonly kind: "malformed"; readonly detail: string }

const read = <A>(value: A): Read<A> => ({ kind: "read", value })

const malformed = <A>(detail: string): Read<A> => ({ kind: "malformed", detail })

/** The JSON text of a string: the one quoting of a text in the protocol and in messages. */
export const jsonString = (text: string): string => writeJson(text)

/** Code point order of two texts, which is the order of their UTF-8 bytes. */
export const compareText = (a: string, b: string): -1 | 0 | 1 => {
	const c = compareCodePoints(a, b)
	return c < 0 ? -1 : c > 0 ? 1 : 0
}

const compareKeys = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): number => {
	for (let i = 0; i < a.length && i < b.length; i++) {
		const c = compareText(a[i] ?? "", b[i] ?? "")
		if (c !== 0) {
			return c
		}
	}
	return a.length - b.length
}

type JsonRecord = Readonly<Record<string, unknown>>

const isRecord = (v: unknown): v is JsonRecord =>
	typeof v === "object" && v !== null && !Array.isArray(v)

const isNfc = (text: string): boolean => text.isWellFormed() && text.normalize("NFC") === text

/** Whether a number's text is a safe integer's canonical text: no sign on zero, no leading zero, no fraction. */
const isCanonicalInteger = (text: string): boolean => {
	const n = Number(text)
	return Number.isSafeInteger(n) && `${n}` === text && text !== "-0"
}

/**
 * The plain value of JSON a canonical text holds (docs/desc.md section 1): no null, integers in the safe range, every
 * string and key NFC; anything else malformed, naming the path of the first offending node.
 */
const plainOf = (v: Json, path: string): Read<unknown> => {
	if (typeof v === "boolean") {
		return read(v)
	}
	if (typeof v === "string") {
		return isNfc(v) ? read(v) : malformed(`${path} is no NFC string`)
	}
	switch (v.tag) {
		case "JsonNull":
			return malformed(`${path} is null`)
		case "JsonNumber":
			return isCanonicalInteger(v.text)
				? read(Number(v.text))
				: malformed(`${path} is no safe integer`)
		case "JsonArray": {
			const items: Array<unknown> = []
			for (const [i, item] of v.items.entries()) {
				const one = plainOf(item, `${path}[${i}]`)
				if (one.kind === "malformed") {
					return one
				}
				items.push(one.value)
			}
			return read(items)
		}
		case "JsonObject": {
			const members: Array<readonly [string, unknown]> = []
			for (const [k, member] of v.members) {
				if (!isNfc(k)) {
					return malformed(`${path} holds a key that is no NFC string`)
				}
				const one = plainOf(member, `${path}.${k}`)
				if (one.kind === "malformed") {
					return one
				}
				members.push([k, one.value])
			}
			return read(Object.fromEntries(members))
		}
	}
}

/**
 * Reads `text` as one canonical JSON text (members in code point order, no whitespace, no null, safe integers, NFC
 * strings), to its plain value.
 */
export const readCanonical = (text: string): Read<unknown> => {
	const parsed = readJson(text)
	if (parsed.tag === "Refused") {
		return malformed(`not JSON: ${parsed.fault.fault} at ${parsed.fault.at}`)
	}
	return canonicalJson(parsed.value) === text
		? plainOf(parsed.value, "$")
		: malformed("not canonical JSON")
}

const exactly = (v: unknown, members: ReadonlyArray<string>, what: string): Read<JsonRecord> => {
	if (!isRecord(v)) {
		return malformed(`${what} is no object`)
	}
	const keys = Object.keys(v).toSorted(compareText)
	return keys.length === members.length && keys.every((k, i) => k === members[i])
		? read(v)
		: malformed(`${what} is not exactly {${members.join(", ")}}`)
}

const isCount = (v: unknown): v is number =>
	typeof v === "number" && Number.isSafeInteger(v) && v >= 0

const isDigit = (code: number): boolean => code >= 0x30 && code <= 0x39

const isCode = (v: unknown): v is string =>
	typeof v === "string" &&
	v.length === 6 &&
	v.startsWith("GZ") &&
	isDigit(v.charCodeAt(2)) &&
	isDigit(v.charCodeAt(3)) &&
	isDigit(v.charCodeAt(4)) &&
	isDigit(v.charCodeAt(5))

/** Reads a JSON array element by element, each strictly after the one before by its key. */
const readSeq = <A>(
	v: unknown,
	what: string,
	readOne: (item: unknown) => Read<A>,
	key: (a: A) => ReadonlyArray<string>
): Read<ReadonlyArray<A>> => {
	if (!Array.isArray(v)) {
		return malformed(`${what} is no array`)
	}
	const items: ReadonlyArray<unknown> = v
	const out: Array<A> = []
	for (const item of items) {
		const one = readOne(item)
		if (one.kind === "malformed") {
			return one
		}
		const last = out.at(-1)
		if (last !== undefined && compareKeys(key(last), key(one.value)) >= 0) {
			return malformed(`${what} is not in ascending order, each once`)
		}
		out.push(one.value)
	}
	return read(out)
}

const readModule = (v: unknown): Read<ModuleOutput> => {
	const r = exactly(v, ["dts", "js", "module"], "a module output")
	if (r.kind === "malformed") {
		return r
	}
	const { dts, js, module } = r.value
	return typeof dts === "string" && typeof js === "string" && typeof module === "string"
		? read({ module, js, dts })
		: malformed("a module output's members are no strings")
}

const isDocumentKind = (v: unknown): v is DocumentKind => documentKinds.some((k) => k === v)

const readDocument = (v: unknown): Read<Document> => {
	const r = exactly(v, ["kind", "name", "root", "text"], "a document")
	if (r.kind === "malformed") {
		return r
	}
	const { kind, name, root, text } = r.value
	return isDocumentKind(kind) &&
		typeof name === "string" &&
		typeof root === "string" &&
		typeof text === "string"
		? read({ kind, root, name, text })
		: malformed("a document's members are malformed")
}

const readRefusal = (v: unknown): Read<EngineRefusal> => {
	const r = exactly(v, ["code", "message", "node", "root"], "a refusal")
	if (r.kind === "malformed") {
		return r
	}
	const { code, message, node, root } = r.value
	return isCode(code) && typeof message === "string" && isCount(node) && typeof root === "string"
		? read({ code, root, node, message })
		: malformed("a refusal's members are malformed")
}

const readGenerated = (v: JsonRecord): Read<Answer> => {
	const r = exactly(v, ["documents", "kind", "modules"], "generated")
	if (r.kind === "malformed") {
		return r
	}
	const modules = readSeq(r.value["modules"], "modules", readModule, (m) => [m.module])
	if (modules.kind === "malformed") {
		return modules
	}
	const documents = readSeq(r.value["documents"], "documents", readDocument, (d) => [
		d.kind,
		d.root,
		d.name
	])
	if (documents.kind === "malformed") {
		return documents
	}
	return read({ kind: "generated", modules: modules.value, documents: documents.value })
}

const readRefused = (v: JsonRecord): Read<Answer> => {
	const r = exactly(v, ["kind", "refusals"], "refused")
	if (r.kind === "malformed") {
		return r
	}
	const refusals = r.value["refusals"]
	if (!Array.isArray(refusals)) {
		return malformed("refusals is no array")
	}
	const items: ReadonlyArray<unknown> = refusals
	const out: Array<EngineRefusal> = []
	for (const item of items) {
		const one = readRefusal(item)
		if (one.kind === "malformed") {
			return one
		}
		out.push(one.value)
	}
	const [first, ...rest] = out
	return first === undefined
		? malformed("refused with no refusal")
		: read({ kind: "refused", refusals: [first, ...rest] })
}

const readUnreadable = (v: JsonRecord): Read<Answer> => {
	const r = exactly(v, ["code", "kind", "message", "path"], "unreadable")
	if (r.kind === "malformed") {
		return r
	}
	const { code, message, path } = r.value
	return (code === "GZ0001" || code === "GZ0002") &&
		typeof message === "string" &&
		typeof path === "string"
		? read({ kind: "unreadable", code, path, message })
		: malformed("unreadable's members are malformed")
}

const readIce = (v: JsonRecord): Read<Answer> => {
	const r = exactly(v, ["kind", "message"], "ice")
	if (r.kind === "malformed") {
		return r
	}
	const { message } = r.value
	return typeof message === "string"
		? read({ kind: "ice", message })
		: malformed("ice's message is no string")
}

/** Reads one answer line (without its newline). */
export const readAnswer = (line: string): Read<Answer> => {
	const parsed = readCanonical(line)
	if (parsed.kind === "malformed") {
		return parsed
	}
	const envelope = exactly(parsed.value, ["answer", "format", "version"], "the answer line")
	if (envelope.kind === "malformed") {
		return envelope
	}
	if (envelope.value["format"] !== "grizzle.engine.answer" || envelope.value["version"] !== 1) {
		return malformed("not grizzle.engine.answer version 1")
	}
	const answer = envelope.value["answer"]
	if (!isRecord(answer)) {
		return malformed("the answer is no object")
	}
	switch (answer["kind"]) {
		case "generated":
			return readGenerated(answer)
		case "refused":
			return readRefused(answer)
		case "unreadable":
			return readUnreadable(answer)
		case "ice":
			return readIce(answer)
		default:
			return malformed("no answer of kind generated, refused, unreadable or ice")
	}
}

/** The text of a history of the request: none yet, or the committed snapshot's canonical text. */
export type HistoryText =
	| { readonly kind: "fresh" }
	| { readonly kind: "installed"; readonly snapshot: string }

/**
 * The request line of a generate run (without its newline): every installation's compile input text and history, in
 * ascending order of root, written in canonical order around texts that are canonical already.
 */
export const generateRequest = (
	installations: ReadonlyArray<{ readonly input: string; readonly history: HistoryText }>
): string => {
	const texts = installations.map((i) => {
		const history =
			i.history.kind === "fresh"
				? `{"kind":"fresh"}`
				: `{"kind":"installed","snapshot":${i.history.snapshot}}`
		return `{"history":${history},"input":${i.input}}`
	})
	return `{"format":"grizzle.engine.request","request":{"installations":[${texts.join(",")}],"kind":"generate"},"version":1}`
}
