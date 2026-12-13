/**
 * The members a served file holds that its type does not declare (undeclaredMembers): each record the file holds, read
 * at its place in served/forms.ts ServedFile as the TypeScript checker resolves it over the engine's project
 * (test/support/record-shape.ts typeGraphsOf), holds only members some type standing there declares. The writer writes
 * a record as it is given, every member it holds (served/json.ts ServedWriter), so an object wider than the type its
 * place declares, a LawField where a Heading's column stands, is written whole, its every other member in the file,
 * though no reader reads one; this finds each such member, by the type it stands in and its place.
 *
 * A value is read at the types standing at its place, a union's members each one: a record at the object types among
 * them, an intersection of objects one type of all their members, cut to those whose members of literal types alone
 * hold the record's values at them (a discriminated union's alternative its tag names), a list at the arrays and the
 * tuples, element by element, a Map at the Maps, its keys and values, and a Set at the Sets. A record's member is
 * declared where a type it is read at declares it or holds an index signature, and read on at the types it declares
 * there. A place some type of which the checker resolves to no structure (`any`, `unknown`, `object`, a type parameter)
 * holds whatever it holds; a value of a class (a Roster, a host Numeric, a vector) is its class's, which the file holds
 * by its canonical payload, and a scalar is no record.
 */

import { Array as Arr, Number as Num, Option, Order, Record as Rec, String as Str } from "effect"
import { trustedJson } from "#compiler/core/trusted.ts"
import type { ServedFile } from "#compiler/served/forms.ts"
import { repoRoot } from "#test/support/files.ts"
import { type TypeGraph, typeGraphsOf, type TypeNode } from "#test/support/record-shape.ts"

/** The served file's type graph, resolved once, when the module loads (typeGraphsOf). */
const servedGraph: TypeGraph = typeGraphsOf(`${repoRoot}packages/engine`).served

/**
 * The value of a literal type of its text, where it is a string (the checker prints one as its JSON text, which
 * core/trusted.ts trustedJson reads), a number or a boolean; none for any other.
 */
const literalValue = (text: string): { readonly value: unknown } | undefined => {
	if (Str.startsWith('"')(text)) {
		return { value: trustedJson<string>(text) }
	}
	if (text === "true" || text === "false") {
		return { value: text === "true" }
	}
	return Num.parse(text).pipe(
		Option.map((value) => ({ value })),
		Option.getOrUndefined
	)
}

/** A record's type as it is read (see the module's doc): its members' types by name, its index signatures' values. */
interface RecordType {
	readonly text: string
	readonly members: ReadonlyMap<string, ReadonlyArray<number>>
	readonly indexes: ReadonlyArray<number>
}

/** Whether a plain record: a value of no class, an array's, a Map's and a Set's aside. */
const isPlainRecord = (value: object): value is Readonly<Record<string, unknown>> => {
	const proto: unknown = Object.getPrototypeOf(value)
	return proto === Object.prototype || proto === null
}

/**
 * Every member of `file`, read back, that its type does not declare at its place (see the module's doc): each named by
 * the type it stands in, the member, and the first place it stands, once for each type and member.
 */
export const undeclaredMembers = (file: ServedFile): ReadonlyArray<string> => {
	const graph = servedGraph
	const node = (id: number): TypeNode => {
		const found = graph.nodes.get(id)
		if (found === undefined) {
			throw new Error(`the served file's type graph holds no type ${id}`)
		}
		return found
	}
	/** The types standing at a place of types `ids`, every union's members in its place. */
	const alternatives = (ids: ReadonlyArray<number>): ReadonlyArray<number> => {
		const out = new Set<number>()
		const add = (id: number): void => {
			const n = node(id)
			if (n.kind === "union") {
				for (const member of n.members) {
					add(member)
				}
			} else {
				out.add(id)
			}
		}
		for (const id of ids) {
			add(id)
		}
		return [...out]
	}
	/** Whether a type holds whatever its place holds: the checker resolves it to no structure. */
	const opaque = (n: TypeNode): boolean =>
		n.kind === "type parameter" ||
		n.kind === "other" ||
		(n.kind === "primitive" && (n.name === "any" || n.name === "unknown" || n.name === "object"))
	/** The literal values a type of literals alone admits, `undefined` among them where it does; none for any other. */
	const literals = (id: number): ReadonlyArray<unknown> | undefined => {
		const values: Array<unknown> = []
		for (const alt of alternatives([id])) {
			const n = node(alt)
			if (n.kind === "primitive" && n.name === "undefined") {
				values.push(undefined)
				continue
			}
			const value = n.kind === "literal" ? literalValue(n.text) : undefined
			if (value === undefined) {
				return undefined
			}
			values.push(value.value)
		}
		return values
	}
	/** The record type of an object type, or of an intersection of them, every part's members one type's. */
	const recordType = (id: number): RecordType | undefined => {
		const n = node(id)
		if (n.kind === "object") {
			return {
				text: n.text,
				members: new Map(Arr.map(n.members, (m) => [m.name, [m.type]] as const)),
				indexes: Arr.map(n.indexes, (i) => i.type)
			}
		}
		if (n.kind !== "intersection") {
			return undefined
		}
		const parts = Arr.flatMap(alternatives(n.members), (part) => {
			const r = recordType(part)
			return r === undefined ? [] : [r]
		})
		const members = new Map<string, ReadonlyArray<number>>()
		for (const part of parts) {
			for (const [name, types] of part.members) {
				members.set(name, [...(members.get(name) ?? []), ...types])
			}
		}
		return {
			text: Arr.join(
				Arr.map(parts, (p) => p.text),
				" & "
			),
			members,
			indexes: Arr.flatMap(parts, (p) => p.indexes)
		}
	}
	/** Whether a record's values at `type`'s members of literal types alone are among the literals each admits. */
	const discriminates = (type: RecordType, record: Readonly<Record<string, unknown>>): boolean =>
		Arr.every([...type.members], ([name, types]) =>
			Arr.every(types, (t) => {
				const admitted = literals(t)
				return admitted === undefined || admitted.includes(record[name])
			})
		)
	/**
	 * The types a list's element at `at` is read at, of the arrays, tuples and intersections holding one among `alts`: a
	 * tuple's element at its position, or, from a rest or a variadic element on (ElementFlags Rest 4 and Variadic 8),
	 * that element's.
	 */
	const elementTypes = (alts: ReadonlyArray<number>, at: number): ReadonlyArray<number> =>
		Arr.flatMap(alts, (alt) => {
			const n = node(alt)
			if (n.kind === "collection" && (n.name === "Array" || n.name === "ReadonlyArray")) {
				return Arr.take(n.args, 1)
			}
			if (n.kind === "tuple") {
				const rest = Arr.findFirstIndex(n.flags, (f) => (f & 12) !== 0)
				const from = Option.getOrElse(rest, () => n.elements.length)
				const element = at < from ? n.elements[at] : n.elements[from]
				return element === undefined ? [] : [element]
			}
			return n.kind === "intersection" ? elementTypes(alternatives(n.members), at) : []
		})
	/** The types a collection named `name`'s argument at `arg` is, of those among `alts`. */
	const collectionArgs = (
		alts: ReadonlyArray<number>,
		names: ReadonlyArray<string>,
		arg: number
	): ReadonlyArray<number> =>
		Arr.flatMap(alts, (alt) => {
			const n = node(alt)
			if (n.kind === "collection" && names.includes(n.name)) {
				const t = n.args[arg]
				return t === undefined ? [] : [t]
			}
			return n.kind === "intersection" ? collectionArgs(alternatives(n.members), names, arg) : []
		})
	const found = new Map<string, string>()
	const note = (what: string, path: ReadonlyArray<string | number>): void => {
		if (!found.has(what)) {
			found.set(what, `${what}, at ${Arr.join(Arr.map(path, String), ".")}`)
		}
	}
	/** The types each object has been read at, so an object the file holds at two places of one type is read once. */
	const read = new WeakMap<object, Set<string>>()
	const walk = (
		value: unknown,
		ids: ReadonlyArray<number>,
		path: ReadonlyArray<string | number>
	): void => {
		if (typeof value !== "object" || value === null) {
			return
		}
		const alts = alternatives(ids)
		if (Arr.some(alts, (alt) => opaque(node(alt)))) {
			return
		}
		const at = Arr.join(Arr.map(Arr.sort(alts, Order.Number), String), ",")
		const seen = read.get(value) ?? new Set<string>()
		if (seen.has(at)) {
			return
		}
		seen.add(at)
		read.set(value, seen)
		if (Arr.isArray(value)) {
			for (const [i, item] of value.entries()) {
				walk(item, elementTypes(alts, i), [...path, i])
			}
			return
		}
		if (value instanceof Map) {
			const keys = collectionArgs(alts, ["Map", "ReadonlyMap"], 0)
			const values = collectionArgs(alts, ["Map", "ReadonlyMap"], 1)
			for (const [k, v] of value) {
				walk(k, keys, [...path, "(key)"])
				walk(v, values, [...path, typeof k === "string" || typeof k === "number" ? k : "(value)"])
			}
			return
		}
		if (value instanceof Set) {
			const members = collectionArgs(alts, ["Set", "ReadonlySet"], 0)
			for (const member of value) {
				walk(member, members, [...path, "(member)"])
			}
			return
		}
		if (!isPlainRecord(value)) {
			return
		}
		const types = Arr.flatMap(alts, (alt) => {
			const r = recordType(alt)
			return r === undefined ? [] : [r]
		})
		const fitting = Arr.filter(types, (t) => discriminates(t, value))
		if (fitting.length === 0) {
			note(
				`a record of members ${Arr.join(Arr.sort(Rec.keys(value), Order.String), ", ")} where no type standing there holds one (${Arr.join(
					Arr.map(types, (t) => t.text),
					" | "
				)})`,
				path
			)
			return
		}
		for (const [key, member] of Rec.toEntries(value)) {
			if (member === undefined) {
				continue
			}
			const declared = Arr.flatMap(fitting, (t) => t.members.get(key) ?? [])
			const indexed = Arr.flatMap(fitting, (t) => t.indexes)
			if (declared.length === 0 && indexed.length === 0) {
				note(
					`${key}, which no ${Arr.join(
						Arr.map(fitting, (t) => t.text),
						" | "
					)} declares`,
					[...path, key]
				)
				continue
			}
			walk(member, declared.length > 0 ? declared : indexed, [...path, key])
		}
	}
	walk(file, [graph.root], [])
	return [...found.values()]
}
