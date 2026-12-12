/** What answer-schema.test.ts reads: a read's wire and a write's, each with one call's whole answer drawn and encoded. */

import { jsonText } from "@bjornpagen/grizzle-text/utf8"
import { array, characterOf, element, type Gen, int, string } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec } from "effect"
import { trustedJson } from "#compiler/core/trusted.ts"
import { slotEncoders } from "#compiler/live/codec.ts"
import { events, type Shape } from "#compiler/live/events.ts"
import { answerSchema, type MemberWire, type RoleWitness } from "#compiler/live/shape.ts"
import {
	scalarSchema,
	type WireJson,
	type WireScalar,
	type WireSchema
} from "#compiler/live/wire.ts"

/** A role's witness that names no relation: an answer carries no refusal, which alone names one. */
const noWitness: RoleWitness<WireScalar> = []

/** An int4 field's wire. */
const int4: WireScalar = { carrier: "int4" }

/** A read of rows keyed by `id`, an int4, beside a text `title`: a live read's or an answered one's wire. */
const readWire = (shape: Exclude<Shape, "write">): MemberWire => ({
	shape,
	fields: ["id"],
	input: { kind: "call", params: [], facts: [] },
	record: [
		[
			{ name: "id", field: { kind: "scalar", scalar: int4 } },
			{ name: "title", field: { kind: "scalar", scalar: { carrier: "text" } } }
		]
	],
	key: [{ kind: "scalar", scalar: int4 }]
})

/** A write into `Account` that reads back the `id` it wrote. */
const writeWire: MemberWire = {
	shape: "write",
	input: { kind: "call", params: [], facts: [] },
	outcome: {
		kind: "change",
		relations: ["Account"],
		reads: [[{ name: "id", field: { kind: "scalar", scalar: int4 } }]]
	}
}

/** The shapes of answer, as the events table names them, which it never leaves empty. */
const shapes: Arr.NonEmptyReadonlyArray<Shape> = ((names) => {
	if (!Arr.isReadonlyArrayNonEmpty(names)) {
		throw new Error("the events table declares no shape")
	}
	return names
})(Rec.keys(events))

/** One call's whole answer of a shape: its wire, and the answer's JSON as the slot encoders spell it. */
interface AnswerCase {
	readonly shape: Shape
	readonly wire: MemberWire
	readonly answer: { readonly [member: string]: WireJson }
	readonly drawn: "rows" | "no rows" | "accepted" | "unchanged"
}

const idGen = int(-2_147_483_648, 2_147_483_647)

/**
 * A title of up to six characters, each a whole code point: ASCII, a quote, a backslash, a newline, one outside ASCII
 * and one outside the BMP, never half of a surrogate pair, which no text holds.
 */
const titleGen = string(
	characterOf(
		((points) => {
			if (!Arr.isReadonlyArrayNonEmpty(points)) {
				throw new Error("a roster of at least one character")
			}
			return points
		})(Arr.fromIterable('abc é😀"\\\n'))
	),
	{ min: 0, max: 6 }
)

const countGen = int(0, 1_000)

/** The JSON text of an encoded answer read back, as a client reads the server's body. */
const throughText = (answer: {
	readonly [member: string]: WireJson
}): { readonly [member: string]: WireJson } =>
	trustedJson<{ readonly [member: string]: WireJson }>(jsonText(answer))

/**
 * A drawn answer of any shape: a read's rows, none to three, each an id and a title; or a write's outcome, accepted
 * with its relation's counts or unchanged, each reading back an id. Each is encoded by the member's slot encoders, the
 * ones its events are framed by.
 */
export const answerCaseGen: Gen<AnswerCase> = (source) => {
	const shape = source.draw(element(shapes))
	if (shape === "write") {
		const encoders = slotEncoders(writeWire, noWitness)
		const reads = { __proto__: null, id: source.draw(idGen) }
		const unchanged = source.draw(int(0, 1)) === 0
		const value = unchanged
			? { _tag: "unchanged", reads }
			: {
					_tag: "accepted",
					counts: {
						Account: {
							added: BigInt(source.draw(countGen)),
							deleted: BigInt(source.draw(countGen)),
							put: BigInt(source.draw(countGen))
						}
					},
					reads
				}
		return {
			shape,
			wire: writeWire,
			answer: throughText({ outcome: encoders.outcome(value) }),
			drawn: unchanged ? "unchanged" : "accepted"
		}
	}
	const wire = readWire(shape)
	const encoders = slotEncoders(wire, noWitness)
	const rows = source.draw(
		array((s) => ({ __proto__: null, id: s.draw(idGen), title: s.draw(titleGen) }), {
			min: 0,
			max: 3
		})
	)
	return {
		shape,
		wire,
		answer: throughText({ rows: Arr.map(rows, (row) => encoders.row(row)) }),
		drawn: rows.length === 0 ? "no rows" : "rows"
	}
}

/** The answer schema of a case's wire, its leaves the wire's own scalar schemas. */
export const caseSchema = (c: AnswerCase): WireSchema => answerSchema(c.wire, scalarSchema)
