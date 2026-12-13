import { Array as Arr, Option, String as Str } from "effect"
import type { Choices } from "#oracle/choice.ts"
import {
	isArray,
	isNumber,
	isObject,
	itemsOf,
	type Json,
	type JsonObject,
	jsonArray,
	jsonNull,
	jsonNumber,
	jsonObject,
	member
} from "#oracle/json.ts"
import { drawPattern } from "#oracle/workload/pattern.ts"

/**
 * How deep a drawn value nests before every optional part is left out and every list is drawn empty, so a schema that
 * refers to itself draws a finite value.
 *
 * @limitKind provisional
 * @owner oracle
 * @unit nesting depths
 * @scope one drawn request body
 */
const depthBound = 6

/**
 * The texts a string is drawn from beside the schema's own enums and consts: the empty text, plain words, text past
 * ASCII, a non-NFC text (an e and a combining acute), a NUL, and a long text, so a draw probes each side's refusals
 * at the boundaries a text has.
 */
const texts = [
	"",
	"a",
	"oracle",
	"Ünïcödé ✓",
	"é",
	"\u0000",
	Str.repeat(300)("x"),
	"2026-12-13T00:00:00Z",
	"00000000-0000-4000-8000-000000000000"
] as const

/** The numbers an integer or number is drawn from beside its bounds: zero, one, its negative, and the edges of int4 and of safe integers. */
const numbers = [0, 1, -1, 2147483647, -2147483648, 9007199254740991] as const

/** The value a `$ref` names in the document, where it names one by a JSON pointer from the document's root. */
const resolve = (root: Json, ref: string): Option.Option<Json> => {
	if (!Str.startsWith("#/")(ref)) {
		return Option.none()
	}
	let at: Option.Option<Json> = Option.some(root)
	for (const part of Str.split(Str.slice(2)(ref), "/")) {
		const key = Str.replaceAll("~0", "~")(Str.replaceAll("~1", "/")(part))
		at = Option.flatMap(at, (value) =>
			isArray(value) ? Option.fromNullishOr(value.items[Number(key)]) : member(value, key)
		)
	}
	return at
}

/** A schema's member `key` as a finite number, where it holds one. */
const numberAt = (schema: Json, key: string): Option.Option<number> =>
	Option.flatMap(member(schema, key), (v) => {
		const n = isNumber(v) ? Number(v.text) : Number.NaN
		return Number.isFinite(n) ? Option.some(n) : Option.none()
	})

/** A schema's member `key` as a list, where it holds one; else none. */
const listAt = (schema: Json, key: string): ReadonlyArray<Json> =>
	Option.match(member(schema, key), { onNone: () => [], onSome: itemsOf })

/** A nonempty list's head and tail, where it has a head. */
const nonEmpty = <A>(items: ReadonlyArray<A>): Option.Option<readonly [A, ...ReadonlyArray<A>]> =>
	Arr.isReadonlyArrayNonEmpty(items) ? Option.some(items) : Option.none()

/**
 * How a value is drawn: `valid`, every part as its schema admits it (its pattern, its bounds, every required member),
 * so the call reaches the program; or `probe`, each part now and then at its edges or past them, so the call reaches
 * the sides' refusals.
 */
type Strictness = "valid" | "probe"

/** Whether a draw keeps to its schema: always when valid, with the odds given when probing. */
const keeps = (
	strictness: Strictness,
	choices: Choices,
	numerator: number,
	denominator: number
): boolean => strictness === "valid" || choices.chance(numerator, denominator)

/** A drawn integer between a schema's bounds, or a boundary number where it states none. */
const drawNumber = (
	schema: Json,
	choices: Choices,
	integer: boolean,
	strictness: Strictness
): number => {
	const low = numberAt(schema, "minimum")
	const high = numberAt(schema, "maximum")
	if (Option.isSome(low) && Option.isSome(high) && keeps(strictness, choices, 3, 4)) {
		const span = Math.max(0, Math.floor(high.value - low.value))
		return low.value + (span > 0 ? choices.below(Math.min(span, 0x7fffffff) + 1) : 0)
	}
	const edge = choices.pick(numbers)
	const bounded = Option.isSome(low) && strictness === "valid" ? Math.max(low.value, edge) : edge
	return integer || strictness === "valid" || choices.chance(1, 2) ? bounded : bounded + 0.5
}

/**
 * A value drawn for a JSON Schema (2020-12, as OpenAPI 3.2 writes it), its `$ref`s resolved against `root`: mostly a
 * value the schema admits, sometimes one at its edges or past them (a text it bounds, a number outside its range, an
 * optional member left out), so both sides are asked the same inputs and must agree on each answer or refusal.
 */
export const draw = (
	root: Json,
	schema: Json,
	choices: Choices,
	depth: number,
	strictness: Strictness
): Json => {
	const ref = member(schema, "$ref")
	if (Option.isSome(ref) && typeof ref.value === "string") {
		const target = resolve(root, ref.value)
		return Option.isSome(target)
			? draw(root, target.value, choices, depth + 1, strictness)
			: jsonNull
	}
	const constant = member(schema, "const")
	if (Option.isSome(constant)) {
		return constant.value
	}
	const enumerated = nonEmpty(listAt(schema, "enum"))
	if (Option.isSome(enumerated)) {
		return choices.pick(enumerated.value)
	}
	const alternatives = nonEmpty([...listAt(schema, "oneOf"), ...listAt(schema, "anyOf")])
	if (Option.isSome(alternatives)) {
		return draw(root, choices.pick(alternatives.value), choices, depth + 1, strictness)
	}
	const all = listAt(schema, "allOf")
	if (all.length > 0 && isObject(schema)) {
		const merged = new Map<string, Json>()
		for (const [key, value] of schema.members) {
			if (key !== "allOf") {
				merged.set(key, value)
			}
		}
		for (const part of all) {
			const partRef = member(part, "$ref")
			const target =
				Option.isSome(partRef) && typeof partRef.value === "string"
					? Option.getOrElse(resolve(root, partRef.value), () => part)
					: part
			if (isObject(target)) {
				for (const [key, value] of target.members) {
					merged.set(key, value)
				}
			}
		}
		return draw(root, jsonObject(merged), choices, depth + 1, strictness)
	}
	const declared = member(schema, "type")
	const types = Option.match(declared, {
		onNone: (): ReadonlyArray<Json> =>
			Option.isSome(member(schema, "properties")) ? ["object"] : ["string"],
		onSome: (t) => (isArray(t) ? t.items : [t])
	})
	const type = nonEmpty(types).pipe(
		Option.map((ts) => choices.pick(ts)),
		Option.getOrElse((): Json => "null")
	)
	const drawers: { readonly [name: string]: () => Json } = {
		null: () => jsonNull,
		boolean: () => choices.chance(1, 2),
		integer: () => jsonNumber(String(drawNumber(schema, choices, true, strictness))),
		number: () => jsonNumber(String(drawNumber(schema, choices, false, strictness))),
		string: () => drawString(schema, choices, strictness),
		array: () => jsonArray(drawArray(root, schema, choices, depth, strictness)),
		object: () => drawObject(root, schema, choices, depth, strictness)
	}
	const drawer = typeof type === "string" ? Option.fromNullishOr(drawers[type]) : Option.none()
	return Option.isSome(drawer) ? drawer.value() : jsonNull
}

const drawString = (schema: Json, choices: Choices, strictness: Strictness): string => {
	const pattern = member(schema, "pattern")
	if (
		Option.isSome(pattern) &&
		typeof pattern.value === "string" &&
		keeps(strictness, choices, 7, 8)
	) {
		return drawPattern(pattern.value, choices)
	}
	const format = member(schema, "format")
	if (Option.isSome(format) && format.value === "date-time" && keeps(strictness, choices, 3, 4)) {
		const month = Str.padStart(2, "0")(String(1 + choices.below(12)))
		const day = Str.padStart(2, "0")(String(1 + choices.below(28)))
		return `2026-${month}-${day}T00:00:00Z`
	}
	const text = choices.pick(texts)
	const max = numberAt(schema, "maxLength")
	return Option.isSome(max) && keeps(strictness, choices, 3, 4)
		? Str.slice(0, Math.max(0, max.value))(text)
		: text
}

const drawArray = (
	root: Json,
	schema: Json,
	choices: Choices,
	depth: number,
	strictness: Strictness
): ReadonlyArray<Json> => {
	const prefix = listAt(schema, "prefixItems")
	if (prefix.length > 0) {
		return Arr.map(prefix, (item) => draw(root, item, choices, depth + 1, strictness))
	}
	const items = member(schema, "items")
	if (Option.isNone(items) || depth >= depthBound) {
		return []
	}
	const min = numberAt(schema, "minItems").pipe(Option.getOrElse(() => 0))
	const max = numberAt(schema, "maxItems").pipe(Option.getOrElse(() => min + 3))
	const count = min + choices.below(Math.max(0, max - min) + 1)
	return Array.from({ length: count }, () =>
		draw(root, items.value, choices, depth + 1, strictness)
	)
}

const drawObject = (
	root: Json,
	schema: Json,
	choices: Choices,
	depth: number,
	strictness: Strictness
): JsonObject => {
	const properties = member(schema, "properties")
	const required = listAt(schema, "required")
	const out = new Map<string, Json>()
	if (Option.isSome(properties) && isObject(properties.value)) {
		for (const [key, declared] of properties.value.members) {
			const mandatory = Arr.some(required, (r) => r === key)
			const kept = mandatory
				? keeps(strictness, choices, 49, 50)
				: depth < depthBound && choices.chance(1, 2)
			if (kept) {
				out.set(key, draw(root, declared, choices, depth + 1, strictness))
			}
		}
	}
	return jsonObject(out)
}
