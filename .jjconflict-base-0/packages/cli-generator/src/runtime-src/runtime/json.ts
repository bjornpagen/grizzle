import { regex } from "arkregex"
import {
	Array as Arr,
	Data,
	Formatter,
	Predicate,
	Record as Rec,
	Result,
	String as Str
} from "effect"

/**
 * JSON text (RFC 8259), for the generated runtime and the generator alike: the one reader of a text's value, which reads
 * exactly the value JSON.parse reads, with a reviver (ECMAScript's JSON.parse source text access) or without, and a
 * value's indented text. It is written to the generated runtime's standard, where JSON.parse and JSON.stringify are
 * Effect's globalJson errors in every module and Schema never runs, so the reader is its own: one scan of the text by
 * its grammar, its own stack, so no nesting overflows it, each token read where it begins by a sticky expression of its
 * grammar, and a refusal a value (`InvalidJsonText`), never a throw. A value's text is Effect's writer of JSON
 * (`Formatter.formatJson`), which writes JSON.stringify's text of every JSON value.
 */

/**
 * A JSON value (RFC 8259): what JSON text spells, and nothing it cannot. An object member that may be absent is
 * optional, never `undefined`, so a value of this type has exactly one text.
 */
type Json =
	| null
	| boolean
	| number
	| string
	| ReadonlyArray<Json>
	| { readonly [member: string]: Json }

/**
 * Text that is not one JSON text (RFC 8259), as JSON.parse refuses it, or text whose reviver
 * threw. It carries nothing of the text, which may hold a secret, nor where the text went wrong,
 * which would quote it.
 */
export class InvalidJsonText extends Data.TaggedError("InvalidJsonText") {}

/**
 * What a reviver is told of a value beside it (ECMAScript's JSON.parse source text access): the source text a primitive
 * was read from (`Sourced`), or none, for an array, an object, or a value a reviver put in place of the one read.
 */
export type ReviverContext =
	| { readonly _tag: "Sourced"; readonly source: string }
	| { readonly _tag: "Unsourced" }

/** The context of a value whose source text is none. */
const unsourced: ReviverContext = { _tag: "Unsourced" }

/**
 * A JSON.parse reviver (ECMAScript's JSON.parse source text access): each value with its key,
 * innermost first, and its context.
 */
export type JsonReviver = (key: string, value: unknown, context: ReviverContext) => unknown

/** JSON's whitespace (RFC 8259 `ws`): space, horizontal tab, line feed and carriage return, a run of any length. */
const whitespace = regex("[ \\t\\n\\r]*", "y")

/** A run of a string's characters JSON writes as themselves: any code unit but a quotation mark, a reverse solidus or a control. */
const plainRun = regex('[^"\\\\\\u0000-\\u001f]*', "y")

/** A number (RFC 8259 `number`): a minus, an integer part with no leading zero, a fraction and an exponent, each but the integer optional. */
const numberToken = regex("-?(?:0|[1-9][0-9]*)(?:\\.[0-9]+)?(?:[eE][+-]?[0-9]+)?", "y")

/** The four hex digits of a `\u` escape, either case. */
const hexEscape = regex("[0-9a-fA-F]{4}", "y")

/** Where `pattern`, a sticky expression of a token's grammar, ends matched at `at` of `text`, or undefined where it does not match there. */
const endOf = (pattern: RegExp, text: string, at: number): number | undefined => {
	pattern.lastIndex = at
	return pattern.test(text) ? pattern.lastIndex : undefined
}

/** Where `run`, a sticky expression of a run of characters, which matches everywhere (none of them is a run), ends from `at` of `text`. */
const endOfRun = (run: RegExp, text: string, at: number): number => {
	run.lastIndex = at
	run.test(text)
	return run.lastIndex
}

/**
 * How a value was read from the text, kept beside it for a reviver (ECMAScript's JSON Parse Record): a primitive's
 * source text, an array's items' records by index, an object's members' records by key, a duplicated key's the last
 * one, whose value the object holds; or none, where the scan keeps no records or a reviver replaced the value read.
 */
type ParseRecord =
	| { readonly _tag: "Unkept" }
	| { readonly _tag: "Primitive"; readonly value: unknown; readonly source: string }
	| {
			readonly _tag: "Items"
			readonly value: unknown
			readonly elements: ReadonlyArray<ParseRecord>
	  }
	| {
			readonly _tag: "Members"
			readonly value: unknown
			readonly entries: ReadonlyMap<string, ParseRecord>
	  }

/** The record of a value the scan kept none of. */
const unkept: ParseRecord = { _tag: "Unkept" }

/** No members' records: an empty object's, and a value's a reviver put where the scan did not read it. */
const noRecords: ReadonlyMap<string, ParseRecord> = new Map()

/** The records a frame keeps of its items or members: each one's, where the scan keeps records, else none. */
type Kept<A> = { readonly _tag: "Kept"; readonly records: A } | { readonly _tag: "Unkept" }

/** An array or an object the scan is inside, its items or members so far, and their records when it keeps them. */
type Open =
	| {
			readonly _tag: "Items"
			readonly items: Array<unknown>
			readonly records: Kept<Array<ParseRecord>>
	  }
	| {
			readonly _tag: "Members"
			readonly members: Record<string, unknown>
			readonly records: Kept<Map<string, ParseRecord>>
			/** The key of the member whose value is read next. */
			key: string
	  }

/**
 * A member of an object as JSON.parse defines it, an own data property: `__proto__` defined as one, where an
 * assignment would set the object's prototype; any other key assigned, which defines the same property on an object
 * whose prototype holds no setter but `__proto__`'s, at the speed of a store.
 */
const define = (members: Record<string, unknown>, key: string, value: unknown): void => {
	if (key === "__proto__") {
		Reflect.defineProperty(members, key, {
			configurable: true,
			enumerable: true,
			value,
			writable: true
		})
		return
	}
	members[key] = value
}

/** The character each two-character escape stands for, by the character after its reverse solidus. */
const escapes: ReadonlyMap<string, string> = new Map([
	['"', '"'],
	["\\", "\\"],
	["/", "/"],
	["b", "\b"],
	["f", "\f"],
	["n", "\n"],
	["r", "\r"],
	["t", "\t"]
])

/** One text's scan: where it reads, and whether it keeps each value's record for a reviver. */
class Scan {
	readonly #text: string
	readonly #recording: boolean
	/** Where the next token begins. */
	at = 0

	constructor(text: string, recording: boolean) {
		this.#text = text
		this.#recording = recording
	}

	/** The character at the scan, undefined past the text's end. */
	get next(): string | undefined {
		return this.#text[this.at]
	}

	/** Whether the scan reached the text's end. */
	get done(): boolean {
		return this.at === this.#text.length
	}

	/** Past any whitespace at the scan. */
	skip(): void {
		const head = this.#text[this.at]
		if (head === " " || head === "\n" || head === "\r" || head === "\t") {
			this.at = endOfRun(whitespace, this.#text, this.at + 1)
		}
	}

	/** Past `character` and the whitespace after it, if it is the character at the scan: whether it was. */
	take(character: string): boolean {
		if (this.#text[this.at] !== character) {
			return false
		}
		this.at += 1
		this.skip()
		return true
	}

	/** The source text from `from` to the scan, which a record keeps of a primitive. */
	source(from: number): string {
		return Str.slice(from, this.at)(this.#text)
	}

	/**
	 * The string literal at the scan, a quotation mark there: its runs of plain characters as they are and each escape
	 * as its character, a lone surrogate's among them, as JSON.parse reads it; undefined where it holds a control, an
	 * escape JSON has not, or no closing quotation mark.
	 */
	string(): string | undefined {
		const text = this.#text
		let from = this.at + 1
		let to = endOfRun(plainRun, text, from)
		let read = ""
		for (;;) {
			const head = text[to]
			if (head === '"') {
				this.at = to + 1
				return read + Str.slice(from, to)(text)
			}
			if (head !== "\\") {
				return undefined
			}
			read += Str.slice(from, to)(text)
			const escape = text[to + 1]
			if (escape === "u") {
				if (endOf(hexEscape, text, to + 2) === undefined) {
					return undefined
				}
				read += String.fromCharCode(Number.parseInt(Str.slice(to + 2, to + 6)(text), 16))
				to += 6
			} else {
				const character = escape === undefined ? undefined : escapes.get(escape)
				if (character === undefined) {
					return undefined
				}
				read += character
				to += 2
			}
			from = to
			to = endOfRun(plainRun, text, from)
		}
	}

	/** The member key at the scan and the colon and whitespace after it, or undefined where none is. */
	key(): string | undefined {
		if (this.#text[this.at] !== '"') {
			return undefined
		}
		const key = this.string()
		this.skip()
		return key !== undefined && this.take(":") ? key : undefined
	}

	/** The number at the scan, its token's value as JSON.parse reads it (ECMAScript's StringToNumber), or undefined. */
	number(): number | undefined {
		const end = endOf(numberToken, this.#text, this.at)
		if (end === undefined) {
			return undefined
		}
		const value = Number(Str.slice(this.at, end)(this.#text))
		this.at = end
		return value
	}

	/** Past `word`, a literal's spelling, if the text spells it at the scan: whether it does. */
	word(word: string): boolean {
		for (let i = 0; i < word.length; i++) {
			if (this.#text[this.at + i] !== word[i]) {
				return false
			}
		}
		this.at += word.length
		return true
	}

	/** The string, literal or number at the scan as JSON.parse reads it, or undefined where none begins there. */
	scalar(): unknown {
		if (this.#text[this.at] === '"') {
			return this.string()
		}
		if (this.word("true")) {
			return true
		}
		if (this.word("false")) {
			return false
		}
		if (this.word("null")) {
			return null
		}
		return this.number()
	}

	/** A primitive's record, read from `from` to the scan, when the scan keeps records. */
	primitive(value: unknown, from: number): ParseRecord {
		return this.#recording ? { _tag: "Primitive", value, source: this.source(from) } : unkept
	}

	/** An array's frame, keeping its items' records when the scan keeps records. */
	items(): Open {
		return {
			_tag: "Items",
			items: [],
			records: this.#recording ? { _tag: "Kept", records: [] } : { _tag: "Unkept" }
		}
	}

	/** An object's frame, reading its first member's value next, keeping its members' records when the scan keeps them. */
	members(key: string): Open {
		return {
			_tag: "Members",
			members: {},
			records: this.#recording
				? { _tag: "Kept", records: new Map<string, ParseRecord>() }
				: { _tag: "Unkept" },
			key
		}
	}
}

/** A text's value read whole, with its record when the scan kept them. */
interface Parsed {
	readonly value: unknown
	readonly record: ParseRecord
}

/**
 * The value of `text` as JSON.parse reads it, or undefined where it is not one JSON text: values read in the order
 * they begin, each array and object a frame of the scan's own stack, and each value read placed in the frame it ends
 * in, every frame it closes placed in turn.
 */
const read = (text: string, recording: boolean): Parsed | undefined => {
	const scan = new Scan(text, recording)
	const open: Array<Open> = []
	scan.skip()
	for (;;) {
		let value: unknown
		let record: ParseRecord
		const head = scan.next
		if (head === "{") {
			scan.take("{")
			if (!scan.take("}")) {
				const key = scan.key()
				if (key === undefined) {
					return undefined
				}
				open.push(scan.members(key))
				continue
			}
			value = {}
			record = recording ? { _tag: "Members", value, entries: noRecords } : unkept
		} else if (head === "[") {
			scan.take("[")
			if (!scan.take("]")) {
				open.push(scan.items())
				continue
			}
			value = []
			record = recording ? { _tag: "Items", value, elements: [] } : unkept
		} else {
			const from = scan.at
			value = scan.scalar()
			if (value === undefined) {
				return undefined
			}
			record = scan.primitive(value, from)
		}
		for (;;) {
			scan.skip()
			const frame = open[open.length - 1]
			if (frame === undefined) {
				return scan.done ? { value, record } : undefined
			}
			if (frame._tag === "Items") {
				frame.items.push(value)
				if (frame.records._tag === "Kept") {
					frame.records.records.push(record)
				}
				if (scan.take(",")) {
					break
				}
				if (!scan.take("]")) {
					return undefined
				}
				open.pop()
				value = frame.items
				record =
					frame.records._tag === "Kept"
						? { _tag: "Items", value, elements: frame.records.records }
						: unkept
				continue
			}
			define(frame.members, frame.key, value)
			if (frame.records._tag === "Kept") {
				frame.records.records.set(frame.key, record)
			}
			if (scan.take(",")) {
				const key = scan.key()
				if (key === undefined) {
					return undefined
				}
				frame.key = key
				break
			}
			if (!scan.take("}")) {
				return undefined
			}
			open.pop()
			value = frame.members
			record =
				frame.records._tag === "Kept"
					? { _tag: "Members", value, entries: frame.records.records }
					: unkept
		}
	}
}

/** Whether a value is an ECMAScript Object, whose properties a reviver's walk visits: anything but a primitive. */
const isObject = (value: unknown): value is { readonly [key: string]: unknown } =>
	(typeof value === "object" && value !== null) || Predicate.isFunction(value)

/**
 * The properties of a value the walk visits, each with its record where the value is still the one read: an array's
 * indices below the length it had as the walk entered it, an object's enumerable own keys as it entered it, a
 * primitive's none.
 */
type Children =
	| { readonly _tag: "None" }
	| {
			readonly _tag: "Items"
			readonly target: object
			readonly length: number
			readonly records: ReadonlyArray<ParseRecord>
	  }
	| {
			readonly _tag: "Members"
			readonly target: object
			readonly keys: ReadonlyArray<string>
			readonly records: ReadonlyMap<string, ParseRecord>
	  }

/** One property of the walk (ECMAScript's InternalizeJSONProperty): its holder and name, its value, and its children. */
interface Visit {
	readonly holder: object
	readonly name: string
	readonly value: unknown
	readonly context: ReviverContext
	readonly children: Children
	/** How many of its children were revived. */
	next: number
}

/**
 * The visit of property `name` of `holder`, its value read as it is now: its record's where the record still holds
 * that value (SameValue), so a primitive's context is its source text and a container's children their records, and
 * none where a reviver replaced it.
 */
const enter = (holder: object, name: string, record: ParseRecord): Visit => {
	const value: unknown = Reflect.get(holder, name)
	const kept = record._tag !== "Unkept" && Object.is(record.value, value) ? record : unkept
	const context: ReviverContext =
		kept._tag === "Primitive" ? { _tag: "Sourced", source: kept.source } : unsourced
	const children: Children = !isObject(value)
		? { _tag: "None" }
		: Arr.isArray(value)
			? {
					_tag: "Items",
					target: value,
					length: value.length,
					records: kept._tag === "Items" ? kept.elements : []
				}
			: {
					_tag: "Members",
					target: value,
					keys: Rec.keys(value),
					records: kept._tag === "Members" ? kept.entries : noRecords
				}
	return { holder, name, value, context, children, next: 0 }
}

/** A revived child of an object or array set where it was read, or deleted where the reviver answered undefined. */
const place = (target: object, name: string, revived: unknown): void => {
	if (revived === undefined) {
		Reflect.deleteProperty(target, name)
		return
	}
	Reflect.defineProperty(target, name, {
		configurable: true,
		enumerable: true,
		value: revived,
		writable: true
	})
}

/**
 * A read value rebuilt by `reviver` as JSON.parse rebuilds it (ECMAScript's InternalizeJSONProperty): from a holder
 * whose one member, the empty key, is the value, each property's children first, then the reviver called on it with
 * its holder as `this`, its answer set in its place or, undefined, deleted from it; walked on the walk's own stack.
 */
const revive = (parsed: Parsed, reviver: JsonReviver): unknown => {
	const visits: Array<Visit> = [enter({ "": parsed.value }, "", parsed.record)]
	for (;;) {
		const visit = visits[visits.length - 1]
		if (visit === undefined) {
			return undefined
		}
		const { children } = visit
		switch (children._tag) {
			case "Items":
				if (visit.next < children.length) {
					const name = `${visit.next}`
					visits.push(enter(children.target, name, children.records[visit.next] ?? unkept))
					continue
				}
				break
			case "Members": {
				const name = children.keys[visit.next]
				if (name !== undefined) {
					visits.push(enter(children.target, name, children.records.get(name) ?? unkept))
					continue
				}
				break
			}
			case "None":
				break
		}
		const revived: unknown = Reflect.apply(reviver, visit.holder, [
			visit.name,
			visit.value,
			visit.context
		])
		visits.pop()
		const parent = visits[visits.length - 1]
		if (parent === undefined) {
			return revived
		}
		switch (parent.children._tag) {
			case "Items":
			case "Members":
				place(parent.children.target, visit.name, revived)
				break
			case "None":
				break
		}
		parent.next += 1
	}
}

/**
 * One JSON text's value, `unknown` until its caller narrows it with a reader of its own, or
 * `InvalidJsonText`. This module is the one door to JSON text, for the generated runtime and the
 * generator alike: Effect's only other reader of JSON text is Schema, which grizzle's standard never runs.
 */
export const parseJson = (text: string): Result.Result<unknown, InvalidJsonText> => {
	const parsed = read(text, false)
	return parsed === undefined ? Result.fail(new InvalidJsonText()) : Result.succeed(parsed.value)
}

/**
 * One JSON text's value as `reviver` rebuilds it, or `InvalidJsonText`, which a reviver that
 * throws also answers.
 */
export const parseRevivedJson = (
	text: string,
	reviver: JsonReviver
): Result.Result<unknown, InvalidJsonText> => {
	const parsed = read(text, true)
	return parsed === undefined
		? Result.fail(new InvalidJsonText())
		: Result.try({
				try: (): unknown => revive(parsed, reviver),
				catch: () => new InvalidJsonText()
			})
}

/**
 * Whether text is one JSON text, as JSON.parse judges it; the value it builds is dropped.
 */
export const isJsonText = (text: string): boolean => read(text, false) !== undefined

/**
 * A JSON value's text indented by two spaces, a member or an item a line, as a document a person
 * reads is printed (`--describe`).
 */
export const indentedJsonText = (value: Json): string => Formatter.formatJson(value, { space: 2 })
