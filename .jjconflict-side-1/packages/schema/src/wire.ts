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

/** A value's canonical text, or the first refusal met writing it. */
export type Written =
	| { readonly kind: "text"; readonly text: string }
	| { readonly kind: "refused"; readonly refusal: WireRefusal }

const refused = (path: string, message: string): Written => ({
	kind: "refused",
	refusal: { code: "GZ0001", path, message }
})

const text = (t: string): Written => ({ kind: "text", text: t })

/** Code point order of two strings, which is the order of their UTF-8 bytes (UTF-16 order differs past U+FFFF). */
export const compareCodePoints = (a: string, b: string): number => {
	const n = Math.min(a.length, b.length)
	for (let i = 0; i < n; i++) {
		const x = a.codePointAt(i) ?? 0
		const y = b.codePointAt(i) ?? 0
		if (x !== y) {
			return x - y
		}
		if (x > 0xffff) {
			i++
		}
	}
	return a.length - b.length
}

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
	typeof v === "object" && v !== null && !Array.isArray(v)

const stringText = (v: string, path: string): Written => {
	if (!v.isWellFormed()) {
		return refused(path, "a string holds a lone surrogate")
	}
	if (v.normalize("NFC") !== v) {
		return refused(path, "a string is not NFC")
	}
	return text(JSON.stringify(v))
}

/** The texts of `items`, each by `write`, or the first refusal. */
const allWritten = <A>(
	items: ReadonlyArray<A>,
	write: (a: A, i: number) => Written
):
	| { readonly kind: "texts"; readonly texts: ReadonlyArray<string> }
	| { readonly kind: "refused"; readonly refusal: WireRefusal } => {
	const texts: Array<string> = []
	for (const [i, item] of items.entries()) {
		const w = write(item, i)
		if (w.kind === "refused") {
			return w
		}
		texts.push(w.text)
	}
	return { kind: "texts", texts }
}

const membersText = (
	members: Readonly<Record<string, Shape>>,
	v: Readonly<Record<string, unknown>>,
	path: string
): Written => {
	const extra = Object.keys(v).find((k) => !Object.hasOwn(members, k))
	if (extra !== undefined) {
		return refused(`${path}.${extra}`, "a member the node does not have")
	}
	const missing = Object.keys(members).find((k) => !Object.hasOwn(v, k))
	if (missing !== undefined) {
		return refused(`${path}.${missing}`, "a member is missing")
	}
	const names = Object.keys(members).toSorted()
	const parts = allWritten(names, (k) => {
		const w = canonical(members[k] ?? { t: "string" }, v[k], `${path}.${k}`)
		return w.kind === "refused" ? w : text(`${JSON.stringify(k)}:${w.text}`)
	})
	return parts.kind === "refused" ? parts : text(`{${parts.texts.join(",")}}`)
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
	return membersText({ ...arm, kind: { t: "enum", values: [kind] } }, v, path)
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
		return text(`[${written.texts.join(",")}]`)
	}
	const sorted = written.texts.toSorted(compareCodePoints)
	const duplicate = sorted.findIndex((t, i) => i > 0 && t === sorted[i - 1])
	return duplicate >= 0
		? refused(path, "a set holds two equal elements")
		: text(`[${sorted.join(",")}]`)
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
				? text(String(v))
				: refused(path, "expected an integer in the safe range")
		case "bool":
			return typeof v === "boolean" ? text(String(v)) : refused(path, "expected a boolean")
		case "enum":
			return (typeof v === "string" || typeof v === "number") && shape.values.includes(v)
				? text(JSON.stringify(v))
				: refused(path, `expected one of ${shape.values.map((x) => JSON.stringify(x)).join(", ")}`)
		case "record":
			return isRecord(v) ? membersText(shape.members, v, path) : refused(path, "expected an object")
		case "sum":
			return sumText(shape.arms, v, path)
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * The preorder index of every object of `v` (desc.ts, wire rule 10): the order of their `{` in the canonical text, each
 * record's members walked in name order, each array in order. `v` is in canonical order.
 */
export const preorder = (shape: Shape, v: unknown): ReadonlyMap<object, number> => {
	const index = new Map<object, number>()
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * Every object of `v` at its preorder index (desc.ts, wire rule 10): the order of their `{` in the canonical text, each
 * record's members walked in name order, each array in order. `v` is in canonical order. The index is a position of
 * the text, never an object's identity: one object a writer reuses at two places (a type, a term, a bound query's
 * rows) is a node at each, so every node after it keeps its own index.
 */
export const preorder = (shape: Shape, v: unknown): ReadonlyArray<object> => {
	const index: Array<object> = []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				index.set(x, index.size)
=======
				index.push(x)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				index.push(x)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				index.push(x)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				index.push(x)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				const members = nodeMembers(s, x)
				for (const k of Object.keys(members).toSorted()) {
					walk(members[k] ?? s, x[k])
				}
				return
			}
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * descDigest: SHA-256 over `grizzle.desc.v1`, a 0x00 byte and the canonical text of `description`, in lowercase hex;
=======
 * descDigest: SHA-256 over `grizzle.desc.v<descVersion>`, a 0x00 byte and the canonical text of `description`, in lowercase hex;
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * descDigest: SHA-256 over `grizzle.desc.v<descVersion>`, a 0x00 byte and the canonical text of `description`, in lowercase hex;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * descDigest: SHA-256 over `grizzle.desc.v<descVersion>`, a 0x00 byte and the canonical text of `description`, in lowercase hex;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * descDigest: SHA-256 over `grizzle.desc.v<descVersion>`, a 0x00 byte and the canonical text of `description`, in lowercase hex;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const nodes = preorder(descShape, input.description).size
=======
	const nodes = preorder(descShape, input.description).length
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	const nodes = preorder(descShape, input.description).length
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	const nodes = preorder(descShape, input.description).length
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	const nodes = preorder(descShape, input.description).length
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
