import { Array as Arr, Result } from "effect"
import {
	isArray,
	isNumber,
	isObject,
	type Json,
	jsonArray,
	jsonNull,
	jsonObject
} from "#oracle/json.ts"

/**
 * What the importer could not carry into a v2 description: the declaration it stands in, by kind and name, and the v1
 * construct v2's description has no node for (or that the importer does not yet translate). A declaration holding one
 * is left out of the description, and every declaration that reads it is left out after it.
 */
export interface Gap {
	readonly declaration: string
	readonly construct: string
}

/**
 * Where a translation stands: the declaration it builds (named in every gap it notes), and the gaps and the
 * approximations of the whole import (a v1 construct carried as a v2 node of a weaker meaning, such as an exact integer
 * as a numeric), each appended as it is met.
 */
export interface Gather {
	readonly declaration: string
	readonly gaps: Array<Gap>
	readonly approximations: Array<Gap>
}

/** A gather for another declaration, sharing the import's lists. */
export const within = (g: Gather, declaration: string): Gather => ({
	declaration,
	gaps: g.gaps,
	approximations: g.approximations
})

/** Notes that `construct` has no v2 node here. */
export const gap = (g: Gather, construct: string): void => {
	g.gaps.push({ declaration: g.declaration, construct })
}

/** Notes that `construct` is carried with a weaker meaning. */
export const approximate = (g: Gather, construct: string): void => {
	g.approximations.push({ declaration: g.declaration, construct })
}

/** The member `key` of a dumped v1 node, or JSON's null where it holds none. */
export const at = (node: Json, key: string): Json =>
	isObject(node) ? (node.members.get(key) ?? jsonNull) : jsonNull

/** The member `key` as a string, or the empty string where it is none. */
export const textAt = (node: Json, key: string): string => {
	const value = at(node, key)
	return typeof value === "string" ? value : ""
}

/** A node's `kind`, or the empty string. */
export const kindOf = (node: Json): string => textAt(node, "kind")

/** The member `key` as a list, or no items. */
export const listAt = (node: Json, key: string): ReadonlyArray<Json> => {
	const value = at(node, key)
	return isArray(value) ? value.items : []
}

/** The member `key` as an object's members (v1's maps from a name to a value), in their order. */
export const entriesAt = (node: Json, key: string): ReadonlyArray<readonly [string, Json]> => {
	const value = at(node, key)
	return isObject(value) ? Arr.fromIterable(value.members) : []
}

/** The strings of a list member. */
export const textsAt = (node: Json, key: string): ReadonlyArray<string> =>
	Arr.filter(listAt(node, key), (item): item is string => typeof item === "string")

/** Whether the dumper wrote JavaScript's `undefined` here (`{"$undefined":true}`), an absent v1 member. */
export const isUndefined = (node: Json): boolean => isObject(node) && node.members.has("$undefined")

/** A dumped bigint's decimal text (`{"$bigint":"…"}`), where the node is one. */
export const bigintText = (node: Json): string => textAt(node, "$bigint")

/** A JSON number's text, where the node is one; else the empty string. */
export const numberText = (node: Json): string => (isNumber(node) ? node.text : "")

/**
 * A dump with its sharing undone: the dumper writes each object and list once, numbered (`$id`; a list as `$array`),
 * and each later meeting as `{"$ref": n}`, so every `$ref` here becomes the value it numbers (the one value, shared, not
 * a copy), and the numbering is dropped. A `$ref` to a value still open around it (a cycle) is `{"$cycle": true}`.
 */
export const unshared = (dump: Json): Json => {
	const numbered = new Map<string, Json>()
	const walk = (node: Json): Json => {
		if (isArray(node)) {
			return jsonArray(Arr.map(node.items, walk))
		}
		if (!isObject(node)) {
			return node
		}
		const ref = node.members.get("$ref")
		if (ref !== undefined && isNumber(ref)) {
			return numbered.get(ref.text) ?? jsonObject([["$cycle", true]])
		}
		const items = node.members.get("$array")
		const value =
			items !== undefined && isArray(items)
				? jsonArray(Arr.map(items.items, walk))
				: jsonObject(
						Arr.filterMap(Arr.fromIterable(node.members), ([key, member]) =>
							key === "$id" ? Result.failVoid : Result.succeed([key, walk(member)] as const)
						)
					)
		const id = node.members.get("$id")
		if (id !== undefined && isNumber(id)) {
			numbered.set(id.text, value)
		}
		return value
	}
	return walk(dump)
}
