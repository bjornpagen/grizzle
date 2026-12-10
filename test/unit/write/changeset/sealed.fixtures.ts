/** What the property of sealed.test.ts reads: its schema, the ChangeSets that hold a caller's buffer, and its box. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { isPlainRecord } from "#compiler/core/record.ts"
import { bytea, int8, vector } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { changeSetOver as ChangeSet, parseChangeSet } from "#compiler/write/changeset/value.ts"

const T = relation("T", { k: int8, b: bytea, e: vector(2) }, ["k"])
const U = relation("U", { k: int8, e: vector(2) }, ["k"])
const Sealed = schema("Sealed", [T, U], [])

/** Where a ChangeSet holds a caller's buffer: in an inserted fact, one the caller froze with its array, a fact of a
 * relation parameter bind closes, or a scalar parameter bind closes. A bytes value is stored only, never a parameter's
 * (types/fields bytea), so only a vector reaches the two bound places. */
type Place =
	| "an inserted fact"
	| "an inserted fact the caller froze"
	| "a bound relation parameter's fact"
	| "a bound scalar parameter"

/** The buffer a caller writes to: a bytes value's or a vector's. */
type Buffer = "bytes" | "vector"

/** Each place a ChangeSet holds a caller's buffer at, with each buffer it may hold there. */
export const heldGen: Gen<readonly [Place, Buffer]> = element([
	["an inserted fact", "bytes"],
	["an inserted fact", "vector"],
	["an inserted fact the caller froze", "bytes"],
	["an inserted fact the caller froze", "vector"],
	["a bound relation parameter's fact", "vector"],
	["a bound scalar parameter", "vector"]
] as const)

/** U's facts at the keys its relation parameter rs holds, as rs states them. */
const fromRows = query(Sealed).rule((r) => {
	const rows = r.relation("rs", { k: int8, e: vector(2) })
	const { k, e } = v(rows, "row")
	return r.match(rows, { k, e }).find({ k, e })
})

/** U's facts at the keys rs holds, e the scalar parameter p. */
const fromParam = query(Sealed).rule((r) => {
	const rows = r.relation("rs", { k: int8 })
	const { k } = v(rows, "row")
	return r.match(rows, { k }).find({ k, e: param("p", vector(2)) })
})

/** The field of T a buffer is a value of. */
const fieldOf = { bytes: "b", vector: "e" } as const

/** A fresh buffer of each kind, its values 1 and 2. */
const bufferOf = (buffer: Buffer): Uint8Array | Float32Array =>
	buffer === "bytes" ? new Uint8Array([1, 2]) : new Float32Array([1, 2])

/** A value of a record, read as unknown. */
const memberOf = (record: unknown, key: string): unknown =>
	isPlainRecord(record) ? record[key] : undefined

/** The numbers a held buffer holds, or none where the value is no buffer. */
const numbersOf = (value: unknown): ReadonlyArray<number> | undefined =>
	value instanceof Uint8Array || value instanceof Float32Array ? Array.from(value) : undefined

/**
 * The case's ChangeSet, built holding the caller's buffer at its place, and the readings of what it holds there: the
 * caller's buffer, which the case writes to, and the held value's numbers, read again after the write.
 */
export const heldOf = (
	place: Place,
	buffer: Buffer
): {
	readonly callers: Uint8Array | Float32Array
	readonly held: () => {
		readonly value: unknown
		readonly numbers: ReadonlyArray<number> | undefined
	}
} => {
	const callers = bufferOf(buffer)
	const field = fieldOf[buffer]
	const fact = { k: 1n, b: new Uint8Array([7]), e: new Float32Array([7, 7]), [field]: callers }
	const read =
		(cs: unknown, at: (parsed: NonNullable<ReturnType<typeof parseChangeSet>>) => unknown) =>
		() => {
			const parsed = parseChangeSet(cs)
			const value = parsed === undefined ? undefined : at(parsed)
			return { value, numbers: numbersOf(value) }
		}
	const firstFact = (facts: unknown): unknown => (Arr.isArray(facts) ? facts[0] : undefined)
	switch (place) {
		case "an inserted fact": {
			const cs = ChangeSet.empty(Sealed).insert(T, [fact])
			return {
				callers,
				held: read(cs, (p) => memberOf(firstFact([...p.inputs.values()][0]), field))
			}
		}
		case "an inserted fact the caller froze": {
			const cs = ChangeSet.empty(Sealed).insert(T, Object.freeze([Object.freeze(fact)]))
			return {
				callers,
				held: read(cs, (p) => memberOf(firstFact([...p.inputs.values()][0]), field))
			}
		}
		case "a bound relation parameter's fact": {
			const cs = ChangeSet.empty(Sealed)
				.insert(U, fromRows)
				.bind({ rs: [{ k: 1n, e: callers }] })
			return { callers, held: read(cs, (p) => memberOf(firstFact(p.values.get("rs")), field)) }
		}
		case "a bound scalar parameter": {
			const cs = ChangeSet.empty(Sealed)
				.insert(U, fromParam)
				.bind({ rs: [{ k: 1n }], p: callers })
			return { callers, held: read(cs, (p) => p.values.get("p")) }
		}
	}
}
