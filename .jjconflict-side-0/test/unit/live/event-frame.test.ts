/**
 * The server frames every event of every shape by the events table (live/codec.ts eventFrame): its frame's kind is the
 * event's name, its data holds exactly the members its descriptor's payload names, and each member is its slot's JSON,
 * so a client reading the frame by the same table (slotDecoders) reads back the event the server framed.
 *
 * Property: over drawn events of every shape (a live read's, an answered read's and a write's), each event's members
 * drawn by their slots (a row of an int4 key and a text, a key, the key a row follows or none, key fields, an outcome,
 * a CallError), the frame's kind and its data's members are the descriptor's, and the client's decoding of its JSON is
 * the event's members. Oracle: the events table (live/events.ts events) and the client's slot decoders, a second
 * implementation of every slot's spelling.
 *
 * Features: every shape, and a row following none.
 */

import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Record as Rec } from "effect"
import type { Shape } from "#compiler/live/events.ts"
import {
	decodedMembers,
	descriptorOf,
	frameCaseGen,
	framed
} from "#test/unit/live/event-frame.fixtures.ts"

type FrameFeature = Shape | "a row following none"

/** Every event of every shape is framed by its descriptor, and a client reads back exactly its members. */
export const everyEventIsFramedByItsDescriptorAndAClientReadsBackExactlyItsMembers =
	property.explore(frameCaseGen, {
		needs: {},
		situations: ["list", "answeredList", "write", "a row following none"] satisfies ReadonlyArray<
			Reached<FrameFeature>
		>,
		check: (_, c: Case<FrameFeature>) => (drawn) =>
			Effect.sync(() => {
				const descriptor = descriptorOf(drawn)
				assert.ok(descriptor !== undefined, "the event is one of its shape's")
				const frame = framed(drawn)
				assert.equal(frame.event, drawn.event._tag, "the frame's kind is the event's name")
				unorderedEqual(
					Rec.keys(frame.data),
					Rec.keys(descriptor.payload),
					"the frame's data holds exactly the payload's members"
				)
				const members = Rec.remove(drawn.event, "_tag")
				assert.deepEqual(
					decodedMembers(drawn, frame.data),
					members,
					"the client reads back the event's members"
				)
				c.note(drawn.shape)
				if (Rec.has(members, "after") && members["after"] === null) {
					c.note("a row following none")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the events table and the client's slot decoders (live/codec.ts slotDecoders)"
		},
		budget: { floor: 200, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/live/codec.ts",
				original: "\t\t\tdata[member] = encoders[slot](ownMember(event, member))",
				replacement:
					'\t\t\tdata[member] = slot === "after" ? null : encoders[slot](ownMember(event, member))',
				why: "Every upsert is framed as following no row: the client reads back an after of null where the event follows a key."
			}
		]
	})
