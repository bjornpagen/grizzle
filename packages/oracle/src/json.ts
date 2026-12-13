import {
	isArray,
	isNumber,
	isObject,
	type Json,
	type JsonObject,
	jsonArray,
	jsonNull,
	jsonNumber,
	jsonObject,
	readJson
} from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Option, Order, String as Str } from "effect"

export {
	isArray,
	isNumber,
	isObject,
	type Json,
	type JsonObject,
	jsonArray,
	jsonNull,
	jsonNumber,
	jsonObject
}

/**
 * A JSON text's value as grizzle's endpoints read it (grizzle-text's reader: numbers kept as their text, so an int8 or
 * a numeric is compared whole, no key twice), or none where the text is no JSON.
 */
export const parseJson = (text: string): Option.Option<Json> => {
	const read = readJson(text)
	return read.tag === "Read" ? Option.some(read.value) : Option.none()
}

/** The member `key` of a JSON value, where it is an object holding one. */
export const member = (value: Json, key: string): Option.Option<Json> =>
	isObject(value) ? Option.fromNullishOr(value.members.get(key)) : Option.none()

/** A JSON value's items, where it is an array; else none. */
export const itemsOf = (value: Json): ReadonlyArray<Json> => (isArray(value) ? value.items : [])

/** A JSON string's text, quoted and escaped as RFC 8259 writes it. */
const quote = (text: string): string => {
	let out = '"'
	for (const ch of text) {
		const code = Option.getOrElse(Str.codePointAt(0)(ch), () => 0)
		if (ch === '"') {
			out += '\\"'
		} else if (ch === "\\") {
			out += "\\\\"
		} else if (code < 0x20) {
			out += `\\u${Str.padStart(4, "0")(code.toString(16))}`
		} else {
			out += ch
		}
	}
	return `${out}"`
}

/**
 * A JSON value's canonical text: no whitespace, every object's members in code point order of their keys, each number
 * as its own text, so two equal values print alike whatever order their members were built in, and two numbers that
 * differ in any digit print differently.
 */
export const canonical = (value: Json): string => {
	if (typeof value === "boolean") {
		return value ? "true" : "false"
	}
	if (typeof value === "string") {
		return quote(value)
	}
	switch (value.tag) {
		case "JsonNull":
			return "null"
		case "JsonNumber":
			return value.text
		case "JsonArray":
			return `[${Arr.join(Arr.map(value.items, canonical), ",")}]`
		case "JsonObject": {
			const keys = Arr.sort([...value.members.keys()], Order.String)
			return `{${Arr.join(
				Arr.map(keys, (key) => `${quote(key)}:${canonical(value.members.get(key) ?? jsonNull)}`),
				","
			)}}`
		}
	}
}
