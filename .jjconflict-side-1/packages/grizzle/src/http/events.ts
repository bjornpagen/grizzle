import type {
	CallError,
	events,
	EventSlot,
	EventSlotValues,
	ListEvent,
	WriteEvent
} from "#compiler/live/index.ts"
import type { WireJson } from "#compiler/plan/runtime.ts"

/**
 * A call's events as their SSE lines carry them (sse.ts SseEvent): each event's kind names it, and its data holds each
 * member of its payload (live/events.ts events) as JSON, encoded by the slot that types it (live/wire.ts
 * slotEncoders): a row, a key, an outcome and an error by the member's wire, and reset's key fields as they are. Every
 * frame's data is typed by its event's payload, so a frame that leaves out a member, or holds one the payload does not,
 * is no frame of it; an event with no payload carries `{}`.
 */

/** Each event slot's JSON encoder, as a member's wire builds them (live/codec.ts slotEncoders). */
export type SlotEncoders = {
	readonly [S in EventSlot]: (value: EventSlotValues<unknown, unknown, CallError>[S]) => WireJson
}

/** The descriptors of each shape's events. */
type Events = typeof events

/** A payload's JSON: one value per member. */
type PayloadJson<P> = { readonly [M in keyof P]: WireJson }

/** The frame of each event of shape S: its kind as the event's name, and its payload's JSON as its data. */
type FrameOf<S extends keyof Events> = {
	readonly [N in keyof Events[S]]: {
		readonly event: N
		readonly data: PayloadJson<Events[S][N] extends { readonly payload: infer P } ? P : never>
	}
}[keyof Events[S]]

/** The frame of a read's event: an upsert holds its row and the key of the row it follows. */
export const listFrame = (slots: SlotEncoders, event: ListEvent<unknown>): FrameOf<"list"> => {
	switch (event._tag) {
		case "reset":
			return { event: event._tag, data: { key: slots.fields(event.key) } }
		case "upsert":
			return {
				event: event._tag,
				data: { row: slots.row(event.row), after: slots.after(event.after) }
			}
		case "remove":
			return { event: event._tag, data: { key: slots.key(event.key) } }
		case "ready":
			return { event: event._tag, data: {} }
		case "error":
			return { event: event._tag, data: { error: slots.error(event.error) } }
		case "end":
			return { event: event._tag, data: {} }
	}
}

/** The frame of a write's event: its outcome, its error, or its end. */
export const writeFrame = (slots: SlotEncoders, event: WriteEvent<unknown>): FrameOf<"write"> => {
	switch (event._tag) {
		case "outcome":
			return { event: event._tag, data: { outcome: slots.outcome(event.outcome) } }
		case "error":
			return { event: event._tag, data: { error: slots.error(event.error) } }
		case "end":
			return { event: event._tag, data: {} }
	}
}

/**
 * The frames of a call refused before any member ran (a request line no route serves, a token, a body): its error,
 * encoded by `error`, then its end, as every failed call ends.
 */
export const refusedFrames = <E extends CallError>(
	error: (value: E) => WireJson,
	refused: E
): readonly [FrameOf<"write">, FrameOf<"write">] => [
	{ event: "error", data: { error: error(refused) } },
	{ event: "end", data: {} }
]
