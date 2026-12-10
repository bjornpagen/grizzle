/** What the properties of body.test.ts read: its spaces, models and helpers. */

import { constants } from "node:buffer"
import { Option } from "effect"
import type { ServedDbContext } from "#adapter/db/context.ts"
import { trusted, trustedJson } from "#compiler/core/trusted.ts"
import { messageMaxBytes } from "#compiler/plan/runtime.ts"

/** A JSON value of each kind JSON spells, as its text. */
export type ValueKind = "null" | "true" | "number" | "string" | "array" | "object"

export const valueText: { readonly [K in ValueKind]: string } = {
	null: "null",
	true: "true",
	number: "1",
	string: '"x"',
	array: "[1]",
	object: '{"a":1}'
}

/**
 * How a value's text stands in the body: bare, after or before a byte order mark, inside spaces, both, or after a
 * byte no UTF-8 holds.
 */
export type Wrapping =
	| "bare"
	| "mark before"
	| "mark after"
	| "spaces"
	| "mark before spaces"
	| "a byte no UTF-8 holds before"

const BYTE_ORDER_MARK = "\uFEFF"

/** A byte no UTF-8 sequence holds (Unicode 3.9, table 3-7). */
const notUtf8 = 0xff

const encoder = new TextEncoder()

/** The body's bytes: the value's text as `wrapping` places it, in UTF-8, or after a byte no UTF-8 holds. */
export const bodyOf = (wrapping: Wrapping, text: string): Uint8Array => {
	switch (wrapping) {
		case "bare":
			return encoder.encode(text)
		case "mark before":
			return encoder.encode(`${BYTE_ORDER_MARK}${text}`)
		case "mark after":
			return encoder.encode(`${text}${BYTE_ORDER_MARK}`)
		case "spaces":
			return encoder.encode(` ${text} `)
		case "mark before spaces":
			return encoder.encode(`${BYTE_ORDER_MARK} ${text} `)
		case "a byte no UTF-8 holds before":
			return Uint8Array.from([notUtf8, ...encoder.encode(text)])
	}
}

/** The text of a wrapping that is UTF-8, as the body spells it; none for one that is no UTF-8. */
export const textOf = (wrapping: Wrapping, text: string): Option.Option<string> => {
	switch (wrapping) {
		case "bare":
			return Option.some(text)
		case "mark before":
			return Option.some(`${BYTE_ORDER_MARK}${text}`)
		case "mark after":
			return Option.some(`${text}${BYTE_ORDER_MARK}`)
		case "spaces":
			return Option.some(` ${text} `)
		case "mark before spaces":
			return Option.some(`${BYTE_ORDER_MARK} ${text} `)
		case "a byte no UTF-8 holds before":
			return Option.none()
	}
}

/** The value JSON.parse makes of `text` as it is, through the one JSON door (core/trusted.ts), none where it refuses it. */
export const parsedAsWritten = Option.liftThrowable((text: string): unknown =>
	trustedJson<unknown>(text)
)

export type BodyFeature =
	| "a body read"
	| "a body refused"
	| "a byte order mark before the JSON"
	| "a body that is no UTF-8"

/**
 * The opened Db's context a body is read for (http/request.ts bodyJson), as the handler opens one only once a call's
 * token is verified: the body's reader reads none of it, so no Db stands behind it.
 */
export const opened = trusted<ServedDbContext>({})

export type BoundFeature =
	| "the bound passed by the last chunk"
	| "the bound passed with chunks left"

/**
 * The most bytes a body holds, the oracle's: the fewer of the longest message PostgreSQL reads and the longest string
 * the running engine builds, read from it (node:buffer's constants.MAX_STRING_LENGTH), since a body of no more UTF-8
 * bytes decodes to no more UTF-16 code units.
 */
export const bodyBound = Math.min(messageMaxBytes, constants.MAX_STRING_LENGTH)

/** How far a body runs past bodyBound: its last chunk passes it, or one or several chunks follow that one. */
export type Overrun = "last chunk" | "one chunk more" | "several chunks more"

/** The chunks after the one that passes the bound, by overrun. */
const chunksAfter: { readonly [K in Overrun]: number } = {
	"last chunk": 0,
	"one chunk more": 1,
	"several chunks more": 3
}

/**
 * A body of one shared chunk of `chunkBytes` zero bytes repeated until it has passed bodyBound, then `overrun`'s
 * chunks more, as a stream of high-water mark 0 that counts the bytes pulled from it and notes its cancel.
 */
export const boundedStream = (
	chunkBytes: number,
	overrun: Overrun
): {
	readonly stream: ReadableStream<Uint8Array>
	readonly pulled: () => number
	readonly cancelled: () => boolean
} => {
	const chunk = new Uint8Array(chunkBytes)
	const chunks = Math.floor(bodyBound / chunkBytes) + 1 + chunksAfter[overrun]
	let pulled = 0
	let cancelled = false
	return {
		stream: new ReadableStream<Uint8Array>(
			{
				pull: (controller) => {
					if (pulled / chunkBytes >= chunks) {
						controller.close()
					} else {
						pulled += chunkBytes
						controller.enqueue(chunk)
					}
				},
				cancel: () => {
					cancelled = true
				}
			},
			{ highWaterMark: 0 }
		),
		pulled: () => pulled,
		cancelled: () => cancelled
	}
}
