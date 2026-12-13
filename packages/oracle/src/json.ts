import {
	canonicalJson as canonical,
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
import { Option, String as Str } from "effect"

export {
	canonical,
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

/** The value a `$ref` names in the document, where it names one by a JSON pointer from the document's root. */
export const resolve = (root: Json, ref: string): Option.Option<Json> => {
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

/** A JSON value's items, where it is an array; else none. */
export const itemsOf = (value: Json): ReadonlyArray<Json> => (isArray(value) ? value.items : [])
