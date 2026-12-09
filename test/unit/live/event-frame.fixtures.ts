/** What event-frame.test.ts reads: a read's wire and a write's, their events drawn, and a client's reading of a frame. */

import { jsonText } from "@bjornpagen/grizzle-text/utf8"
import { element, type Gen, int, string, characterOf, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr, Option, Record as Rec, String as Str } from "effect"
import { trusted, trustedJson } from "#compiler/core/trusted.ts"
import { eventFrame, slotDecoders, slotEncoders } from "#compiler/live/codec.ts"
import {
	callError,
	type EventDescriptor,
	type EventOfShape,
	events,
	type Shape
} from "#compiler/live/events.ts"
import { RowKey } from "#compiler/live/key.ts"
import type { MemberWire, RoleWitness, WireOptions } from "#compiler/live/shape.ts"
import type { WireJson, WireScalar } from "#compiler/live/wire.ts"

/** Effect's Option, as the wire spells an absent value. */
const options: WireOptions = {
	some: Option.some,
	none: Option.none(),
	is: Option.isOption,
	fold: (option, cases) => Option.match(option, cases)
}

/** A role's witness that names no relation: no drawn error is a refusal, which alone carries one. */
const noWitness: RoleWitness<WireScalar> = []

/** A read of rows keyed by `id`, an int4, beside a text `title`: a live read's or an answered one's wire. */
const readWire = (shape: Exclude<Shape, "write">): MemberWire => ({
	shape,
	fields: ["id"],
	input: { kind: "call", params: [], facts: [] },
	record: [
		[
			{ name: "id", field: { kind: "scalar", scalar: { carrier: "int4" } } },
			{ name: "title", field: { kind: "scalar", scalar: { carrier: "text" } } }
		]
	],
	key: [{ kind: "scalar", scalar: { carrier: "int4" } }]
})

/** A write that writes no relation and reads nothing back. */
const writeWire: MemberWire = {
	shape: "write",
	input: { kind: "call", params: [], facts: [] },
	outcome: { kind: "change", relations: [], reads: [[]] }
}

/** Each shape's wire. */
const wireOf = (shape: Shape): MemberWire => (shape === "write" ? writeWire : readWire(shape))

/** A roster the events table declares, which it never leaves empty. */
const declared = <A>(names: ReadonlyArray<A>): Arr.NonEmptyReadonlyArray<A> => {
	if (!Arr.isReadonlyArrayNonEmpty(names)) {
		throw new Error("the events table declares no name here")
	}
	return names
}

/** The shapes of answer, as the events table names them. */
const shapes: Arr.NonEmptyReadonlyArray<Shape> = declared(Rec.keys(events))

/** One case: an event of a shape, its members' values drawn. */
interface FrameCase {
	readonly shape: Shape
	readonly event: { readonly _tag: string; readonly [member: string]: unknown }
}

const idGen = int(-2_147_483_648, 2_147_483_647)

const titleGen = string(characterOf(Str.split('abc é😀"\\\n', "")), { min: 0, max: 6 })

/** A drawn value of each slot. */
const slotValue = (slot: string): Gen<unknown> => {
	switch (slot) {
		case "fields":
			return () => ["id"]
		case "row":
			return (source) => ({ __proto__: null, id: source.draw(idGen), title: source.draw(titleGen) })
		case "key":
			return (source) => RowKey([source.draw(idGen)])
		case "after":
			return weighted<unknown>([
				[1, () => null],
				[3, (source) => RowKey([source.draw(idGen)])]
			])
		case "outcome":
			return () => ({ _tag: "unchanged", reads: { __proto__: null } })
		case "error":
			return (source) => callError("failed", { message: source.draw(titleGen) })
	}
	return () => undefined
}

/** A drawn event of any shape: its name among its shape's events, each member of its payload by its slot. */
export const frameCaseGen: Gen<FrameCase> = (source) => {
	const shape = source.draw(element(shapes))
	const table: { readonly [name: string]: EventDescriptor } = events[shape]
	const name = source.draw(element(declared(Rec.keys(table))))
	const event: Record<string, unknown> = {}
	for (const [member, slot] of Rec.toEntries(table[name]?.payload ?? {})) {
		event[member] = source.draw(slotValue(slot))
	}
	return { shape, event: { ...event, _tag: name } }
}

/** The descriptor of a case's event. */
export const descriptorOf = (c: FrameCase): EventDescriptor | undefined => {
	const table: { readonly [name: string]: EventDescriptor } = events[c.shape]
	return table[c.event._tag]
}

/** The server's frame of a case's event (live/codec.ts eventFrame), its data through its JSON text. */
export const framed = (
	c: FrameCase
): { readonly event: string; readonly data: { readonly [member: string]: WireJson } } => {
	const frame = eventFrame(
		c.shape,
		slotEncoders(wireOf(c.shape), noWitness, options)
	)(trusted<EventOfShape<Shape, unknown, unknown>>(c.event))
	return {
		event: frame.event,
		data: trustedJson<{ readonly [member: string]: WireJson }>(jsonText(frame.data))
	}
}

/** A frame's members as the client reads them (live/codec.ts slotDecoders), each by its event's slot. */
export const decodedMembers = (
	c: FrameCase,
	data: { readonly [member: string]: WireJson }
): Record<string, unknown> => {
	const decoders = slotDecoders(wireOf(c.shape), noWitness, options)
	const out: Record<string, unknown> = {}
	for (const [member, slot] of Rec.toEntries(descriptorOf(c)?.payload ?? {})) {
		const json = data[member]
		out[member] = json === undefined ? undefined : decoders[slot](json)
	}
	return out
}
