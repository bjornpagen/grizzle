/**
 * The compile input's wire form (desc.ts, its header): the canonical JSON writer, the strict reader, the preorder index the
 * SpanTable names nodes by, and descDigest. One walk serves both directions: `canonical` checks a value against its
 * shape and writes its canonical text, sorting every set by its elements' texts; the reader parses JSON, writes what
 * it parsed, and accepts the input only if that text is the input byte for byte.
 */

import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { type CompileInput, descFormat, descVersion, type SemanticDesc } from "#schema/desc.ts"
import { readJson } from "#schema/json.ts"
import { compileInputShape, descShape, type Shape, shapes } from "#schema/shape.ts"

/** A refusal of a text or value that is no canonical compile input, at a JSON path (`$.description.schemas[0].name`). */
export interface WireRefusal {
	readonly code: "GZ0001" | "GZ0002"
	readonly path: string
	readonly message: string
}

/** A value's canonical text, whether every set in it was already in canonical order, or the first refusal met writing it. */
export type Written =
	| { readonly kind: "text"; readonly text: string; readonly ordered: boolean }
	| { readonly kind: "refused"; readonly refusal: WireRefusal }

const refused = (path: string, message: string): Written => ({
	kind: "refused",
	refusal: { code: "GZ0001", path, message }
})

const text = (t: string, ordered: boolean): Written => ({ kind: "text", text: t, ordered })

/** Code point order of two strings, which is the order of their UTF-8 bytes (UTF-16 order differs past U+FFFF). */
export const compareCodePoints = (a: string, b: string): number => {
	const n = Math.min(a.length, b.length)
	for (let i = 0; i < n; i++) {
		const ca = a.charCodeAt(i)
		const cb = b.charCodeAt(i)
		if (ca !== cb) {
			if (ca < 0xd800 && cb < 0xd800) {
				return ca - cb
			}
			const x = a.codePointAt(i) ?? 0
			const y = b.codePointAt(i) ?? 0
			return x - y
		}
		if (ca >= 0xd800 && ca <= 0xdbff) {
			const x = a.codePointAt(i) ?? 0
			const y = b.codePointAt(i) ?? 0
			if (x !== y) {
				return x - y
			}
			if (x > 0xffff) {
				i++
			}
		}
	}
	return a.length - b.length
}

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
	typeof v === "object" && v !== null && !Array.isArray(v)

/** Whether every UTF-16 code unit in `v` is below U+0080 (pure ASCII is guaranteed well-formed and NFC). */
const isAscii = (v: string): boolean => {
	for (let i = 0; i < v.length; i += 1) {
		if (v.charCodeAt(i) >= 0x80) {
			return false
		}
	}
	return true
}

const stringText = (v: string, path: string): Written => {
	if (isAscii(v)) {
		return v.includes("\u0000")
			? refused(path, "a string holds U+0000, which no text of PostgreSQL's holds")
			: text(JSON.stringify(v), true)
	}
	if (!v.isWellFormed()) {
		return refused(path, "a string holds a lone surrogate")
	}
	if (v.normalize("NFC") !== v) {
		return refused(path, "a string is not NFC")
	}
	if (v.includes("\u0000")) {
		return refused(path, "a string holds U+0000, which no text of PostgreSQL's holds")
	}
	return text(JSON.stringify(v), true)
}

/** The texts of `items`, each by `write`, whether every item was already ordered, or the first refusal. */
const allWritten = <A>(
	items: ReadonlyArray<A>,
	write: (a: A, i: number) => Written
):
	| { readonly kind: "texts"; readonly texts: ReadonlyArray<string>; readonly ordered: boolean }
	| { readonly kind: "refused"; readonly refusal: WireRefusal } => {
	const texts: Array<string> = []
	let ordered = true
	let i = 0
	for (const item of items) {
		const w = write(item, i)
		if (w.kind === "refused") {
			return w
		}
		if (!w.ordered) {
			ordered = false
		}
		texts.push(w.text)
		i += 1
	}
	return { kind: "texts", texts, ordered }
}

/** Whether a record also carries a sum's discriminant `kind` member. */
type KindField = { readonly kind: "none" } | { readonly kind: "tag"; readonly tag: string }

const noKindField: KindField = { kind: "none" }

const isSortedStrings = (names: ReadonlyArray<string>): boolean => {
	for (let i = 1; i < names.length; i += 1) {
		const prev = names[i - 1]
		const cur = names[i]
		if (prev !== undefined && cur !== undefined && prev > cur) {
			return false
		}
	}
	return true
}

const membersText = (
	members: Readonly<Record<string, Shape>>,
	v: Readonly<Record<string, unknown>>,
	path: string,
	kindField: KindField
): Written => {
	const names = Object.keys(members)
	const hasTag = kindField.kind === "tag"
	const expectedCount = hasTag ? names.length + 1 : names.length
	let actualCount = 0
	for (const k in v) {
		if (!Object.hasOwn(v, k)) {
			continue
		}
		if (!Object.hasOwn(members, k) && !(hasTag && k === "kind")) {
			return refused(`${path}.${k}`, "a member the node does not have")
		}
		actualCount += 1
	}
	if (actualCount !== expectedCount) {
		for (let i = 0; i < names.length; i += 1) {
			const k = names[i]
			if (k !== undefined && !Object.hasOwn(v, k)) {
				return refused(`${path}.${k}`, "a member is missing")
			}
		}
		if (hasTag && !Object.hasOwn(v, "kind")) {
			return refused(`${path}.kind`, "a member is missing")
		}
	}
	const sorted = hasTag
		? [...names, "kind"].toSorted()
		: isSortedStrings(names)
			? names
			: names.toSorted()
	const parts: Array<string> = []
	let ordered = true
	for (let i = 0; i < sorted.length; i += 1) {
		const k = sorted[i]
		if (k === undefined) {
			continue
		}
		if (kindField.kind === "tag" && k === "kind") {
			parts.push(`"kind":${JSON.stringify(kindField.tag)}`)
			continue
		}
		const w = canonical(members[k] ?? { t: "string" }, v[k], `${path}.${k}`)
		if (w.kind === "refused") {
			return w
		}
		if (!w.ordered) {
			ordered = false
		}
		parts.push(`${JSON.stringify(k)}:${w.text}`)
	}
	return text(`{${parts.join(",")}}`, ordered)
}

const sumText = (
	arms: Readonly<Record<string, Readonly<Record<string, Shape>>>>,
	v: unknown,
	path: string
): Written => {
	if (!isRecord(v) || typeof v["kind"] !== "string") {
		return refused(path, "expected an object with a kind")
	}
	const kind = v["kind"]
	const arm = arms[kind]
	if (!Object.hasOwn(arms, kind) || arm === undefined) {
		return refused(`${path}.kind`, `an unknown kind ${JSON.stringify(kind)}`)
	}
	return membersText(arm, v, path, { kind: "tag", tag: kind })
}

const arrayText = (
	shape: Extract<Shape, { readonly t: "array" }>,
	v: unknown,
	path: string
): Written => {
	if (!Array.isArray(v)) {
		return refused(path, "expected an array")
	}
	if (shape.nonEmpty && v.length === 0) {
		return refused(path, "expected at least one element")
	}
	const items: ReadonlyArray<unknown> = v
	const written = allWritten(items, (e, i) => canonical(shape.of, e, `${path}[${i}]`))
	if (written.kind === "refused") {
		return written
	}
	if (shape.order === "seq") {
		return text(`[${written.texts.join(",")}]`, written.ordered)
	}
	const sorted = written.texts.toSorted(compareCodePoints)
	const duplicate = sorted.findIndex((t, i) => i > 0 && t === sorted[i - 1])
	const inOrder = written.ordered && written.texts.every((t, i) => t === sorted[i])
	return duplicate >= 0
		? refused(path, "a set holds two equal elements")
		: text(`[${sorted.join(",")}]`, inOrder)
}

/**
 * The canonical text of `v` as a value of `shape`, or the refusal, at its path, of the first thing the shape does not
 * admit: a member missing or extra, a kind unknown, a number not a safe integer, a string not NFC, an empty NonEmpty
 * array, two equal elements of a set.
 */
export const canonical = (shape: Shape, v: unknown, path: string): Written => {
	switch (shape.t) {
		case "string":
			return typeof v === "string" ? stringText(v, path) : refused(path, "expected a string")
		case "int":
			return typeof v === "number" && Number.isSafeInteger(v) && !Object.is(v, -0)
				? text(String(v), true)
				: refused(path, "expected an integer in the safe range")
		case "bool":
			return typeof v === "boolean" ? text(String(v), true) : refused(path, "expected a boolean")
		case "enum":
			return (typeof v === "string" || typeof v === "number") && shape.values.includes(v)
				? text(JSON.stringify(v), true)
				: refused(path, `expected one of ${shape.values.map((x) => JSON.stringify(x)).join(", ")}`)
		case "record":
			return isRecord(v)
				? membersText(shape.members, v, path, noKindField)
				: refused(path, "expected an object")
		case "sum":
			return sumText(shape.arms, v, path)
		case "branch":
			return isRecord(v)
				? Object.hasOwn(v, shape.key)
					? canonical(shape.whenPresent, v, path)
					: canonical(shape.whenAbsent, v, path)
				: refused(path, "expected an object")
		case "array":
			return arrayText(shape, v, path)
		case "ref":
			return canonical(shapes[shape.name], v, path)
	}
}

/** The canonical text of a value its shape admits (sortedValue's elements, already admitted whole). */
const admittedText = (shape: Shape, v: unknown): string => {
	const w = canonical(shape, v, "$")
	return w.kind === "text" ? w.text : ""
}

/** Whether `v` is a semantic description: whether its shape admits it. */
const isSemanticDesc = (v: unknown): v is SemanticDesc =>
	canonical(descShape, v, "$").kind === "text"

/** Whether `v` is a compile input: whether its shape admits it. */
const isCompileInput = (v: unknown): v is CompileInput =>
	canonical(compileInputShape, v, "$").kind === "text"

/** The members of a record or sum node's shape. */
const nodeMembers = (
	shape: Extract<Shape, { readonly t: "record" | "sum" }>,
	node: Readonly<Record<string, unknown>>
): Readonly<Record<string, Shape>> =>
	shape.t === "record" ? shape.members : (shape.arms[String(node["kind"])] ?? {})

/**
 * `v` as a value of `shape` with every set in canonical order. A node rebuilt because an array below it was reordered
 * is reported to `moved` with the node it replaces, so what is keyed by a node (its span) follows it.
 */
const sortedValue = (
	shape: Shape,
	v: unknown,
	moved: (from: object, to: object) => void
): unknown => {
	switch (shape.t) {
		case "string":
		case "int":
		case "bool":
		case "enum":
			return v
		case "record":
		case "sum": {
			const r: Readonly<Record<string, unknown>> = isRecord(v) ? v : {}
			const members = nodeMembers(shape, r)
			const out = Object.fromEntries(
				Object.entries(r).map(([k, x]) => [
					k,
					Object.hasOwn(members, k) ? sortedValue(members[k] ?? shape, x, moved) : x
				])
			)
			if (Object.keys(r).every((k) => out[k] === r[k])) {
				return r
			}
			moved(r, out)
			return out
		}
		case "branch":
			return isRecord(v) && Object.hasOwn(v, shape.key)
				? sortedValue(shape.whenPresent, v, moved)
				: sortedValue(shape.whenAbsent, v, moved)
		case "array": {
			const items: ReadonlyArray<unknown> = Array.isArray(v) ? v : []
			const a = items.map((e) => sortedValue(shape.of, e, moved))
			if (shape.order === "seq") {
				return a.every((e, i) => e === items[i]) ? v : a
			}
			return a
				.map((e) => ({ key: admittedText(shape.of, e), e }))
				.toSorted((x, y) => compareCodePoints(x.key, y.key))
				.map(({ e }) => e)
		}
		case "ref":
			return sortedValue(shapes[shape.name], v, moved)
	}
}

/**
 * Every object of `v` at its preorder index (desc.ts, wire rule 10): the order of their `{` in the canonical text, each
 * record's members walked in name order, each array in order. `v` is in canonical order. The index is a position of
 * the text, never an object's identity: one object a writer reuses at two places (a type, a term, a bound query's
 * rows) is a node at each, so every node after it keeps its own index.
 */
export const preorder = (shape: Shape, v: unknown): ReadonlyArray<object> => {
	const index: Array<object> = []
	const walk = (s: Shape, x: unknown): void => {
		switch (s.t) {
			case "string":
			case "int":
			case "bool":
			case "enum":
				return
			case "record":
			case "sum": {
				if (!isRecord(x)) {
					return
				}
				index.push(x)
				const members = nodeMembers(s, x)
				for (const k of Object.keys(members).toSorted()) {
					walk(members[k] ?? s, x[k])
				}
				return
			}
			case "branch":
				if (isRecord(x)) {
					walk(Object.hasOwn(x, s.key) ? s.whenPresent : s.whenAbsent, x)
				}
				return
			case "array":
				for (const e of Array.isArray(x) ? x : []) {
					walk(s.of, e)
				}
				return
			case "ref":
				walk(shapes[s.name], x)
		}
	}
	walk(shape, v)
	return index
}

/**
 * `description` with every set in canonical order, or the refusal of a value that is none; `moved` hears of every
 * node rebuilt on the way, with the node it replaces.
 */
export const sortDesc = (
	description: SemanticDesc,
	moved: (from: object, to: object) => void
):
	| { readonly kind: "sorted"; readonly description: SemanticDesc }
	| { readonly kind: "refused"; readonly refusal: WireRefusal } => {
	const w = canonical(descShape, description, "$.description")
	if (w.kind === "refused") {
		return w
	}
	const sorted = sortedValue(descShape, description, moved)
	return isSemanticDesc(sorted)
		? { kind: "sorted", description: sorted }
		: {
				kind: "refused",
				refusal: { code: "GZ0001", path: "$.description", message: "sorting kept its shape" }
			}
}

/** The canonical text of a compile input, or the refusal of a value that is none. */
export const encodeInput = (input: CompileInput): Written =>
	canonical(compileInputShape, input, "$")

const hex = (bytes: Uint8Array): string =>
	Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")

/**
 * descDigest: SHA-256 over `grizzle.desc.v<descVersion>`, a 0x00 byte and the canonical text of `description`, in lowercase hex;
 * or the refusal of a value that is no semantic description.
 */
export const descDigest = (
	description: SemanticDesc
):
	| { readonly kind: "digest"; readonly digest: string }
	| { readonly kind: "refused"; readonly refusal: WireRefusal } => {
	const w = canonical(descShape, description, "$.description")
	return w.kind === "refused"
		? w
		: {
				kind: "digest",
				digest: hex(
					sha256(new TextEncoder().encode(`${descFormat}.v${descVersion}\u0000${w.text}`))
				)
			}
}

export type Decoded =
	| { readonly kind: "decoded"; readonly input: CompileInput }
	| { readonly kind: "refused"; readonly refusal: WireRefusal }

/**
 * Reads a compile input from its text: exactly the canonical text of a CompileInput of this version, whose spans
 * name nodes of its desc and files of its table, ascending; anything else is refused at its JSON path.
 */
export const decodeInput = (t: string): Decoded => {
	const p = readJson(t)
	if (p.kind === "refused") {
		return {
			kind: "refused",
			refusal: {
				code: "GZ0001",
				path: `$ at character ${p.at}`,
				message: "not JSON of the compile input's form"
			}
		}
	}
	const v = p.value
	if (isRecord(v) && (v["format"] !== descFormat || v["version"] !== descVersion)) {
		return {
			kind: "refused",
			refusal: {
				code: "GZ0002",
				path: "$",
				message: `this reader reads ${descFormat} version ${descVersion} alone`
			}
		}
	}
	const w = canonical(compileInputShape, v, "$")
	if (w.kind === "refused") {
		return w
	}
	if (w.text !== t) {
		return {
			kind: "refused",
			refusal: {
				code: "GZ0001",
				path: `$ at byte ${firstDifference(w.text, t)}`,
				message: "not canonical: members, sets or whitespace out of their one form"
			}
		}
	}
	if (!isCompileInput(v)) {
		return {
			kind: "refused",
			refusal: { code: "GZ0001", path: "$", message: "not a compile input" }
		}
	}
	const input = v
	const outside = spanOutside(input)
	return outside === "within" ? { kind: "decoded", input } : { kind: "refused", refusal: outside }
}

const firstDifference = (a: string, b: string): number => {
	const n = Math.min(a.length, b.length)
	const at = Array.from({ length: n }, (_, i) => i).find((i) => a[i] !== b[i]) ?? n
	return new TextEncoder().encode(a.slice(0, at)).length
}

const spanOutside = (input: CompileInput): WireRefusal | "within" => {
	const nodes = preorder(descShape, input.description).length
	const bad = input.spans.spans.findIndex(
		(s, i) =>
			s.node >= nodes ||
			(i > 0 && s.node <= (input.spans.spans[i - 1]?.node ?? -1)) ||
			s.file >= input.spans.files.length ||
			s.line < 1 ||
			s.column < 1
	)
	return bad < 0
		? "within"
		: {
				code: "GZ0001",
				path: `$.spans.spans[${bad}]`,
				message:
					"spans name nodes of the description, ascending, each once, files of the table, 1-based lines and columns"
			}
}
