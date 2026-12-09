import { Array as Arr, Option, Predicate, Record as Rec, Result } from "effect"
import { exactRecord, ownData } from "#adapter/db/input.ts"
import { readHost } from "#adapter/engine.ts"
import { CallInputRefused } from "#adapter/errors/failures.ts"
import type { PageCall } from "#adapter/page/execute.ts"
import type { ParamText } from "#compiler/plan/common.ts"
import type { PageVariant, ScalarCodec } from "#compiler/plan/read.ts"
import type { InputShape } from "#compiler/plan/runtime.ts"

/**
 * A paged member's window, the `window` of its input (`{ params, facts, window }`), read once at the boundary into the
 * call its statement binds (execute.ts PageCall), before any SQL:
 *
 * - `size`: a safe integer of at least 1, with no upper bound, since the statement binds it as a bigint; any bound is
 *   the caller's.
 * - `anchor`: `{ kind: "start" }`, `{ kind: "after", key }`, `{ kind: "end" }`, `{ kind: "before", key }` or
 *   `{ kind: "at", position }`. Its kind names the page template it runs (anchors). An anchored kind's RowKey holds one
 *   decoded value per comparator of the page's completed order, in that order, each written by its comparator column's
 *   codec as the boundary text the template's seek binds, so a RowKey is read exactly as a row's own values are and no
 *   token stands between them. A position is the count of rows of the completed order before the window, 0 for its
 *   first row: a safe integer of at least 0, with no upper bound, since the statement binds it as a bigint OFFSET.
 *
 * Each value is read once, through its own property's descriptor (db/input.ts ownData, exactRecord, keyValues), the
 * anchor's members once before its kind is dispatched on, and nothing
 * else of it is read: a window that is no record of exactly an anchor and a size, an anchor that is no record of exactly
 * its kind and, for an anchored kind, its key, or, for a positioned one, its position, a key that is no list of one
 * value per comparator, a position that is no safe integer of at least 0, and an accessor anywhere among them are
 * refused with CallInputRefused, its fault naming which; a key value its comparator's codec does not admit is the
 * anchor's refusal.
 *
 * Each anchor kind: the page template it runs, and what it carries beside its kind: nothing, a key or a position.
 */
const anchors = {
	start: { variant: "first", carries: "nothing" },
	after: { variant: "after", carries: "key" },
	end: { variant: "last", carries: "nothing" },
	before: { variant: "before", carries: "key" },
	at: { variant: "at", carries: "position" }
} as const satisfies Record<
	string,
	{ readonly variant: PageVariant; readonly carries: "nothing" | "key" | "position" }
>

/** The kinds of anchor a window takes. */
type AnchorKind = keyof typeof anchors

/** Whether `kind` names an anchor kind: an own key of the anchors table. */
const isAnchorKind = (kind: string): kind is AnchorKind =>
	Arr.some(Rec.keys(anchors), (anchorKind) => anchorKind === kind)

/** A window's size: a safe integer of at least 1. */
const isWindowSize = (value: unknown): value is number =>
	typeof value === "number" && Number.isSafeInteger(value) && value >= 1

/** A window's position: a safe integer of at least 0. */
const isWindowPosition = (value: unknown): value is number =>
	typeof value === "number" && Number.isSafeInteger(value) && value >= 0

const refused = (kind: InputShape): Result.Result<never, CallInputRefused> =>
	Result.fail(new CallInputRefused({ fault: { kind } }))

/**
 * The values of a RowKey, a list of exactly `length` values, each read through its index's own descriptor; or none, for
 * any other value, and for one holding an accessor or a hole among them.
 */
const keyValues = (key: unknown, length: number): ReadonlyArray<unknown> | undefined => {
	if (!Arr.isArray(key) || Reflect.ownKeys(key).length !== length + 1) {
		return undefined
	}
	const values: Array<unknown> = []
	for (let at = 0; at < length; at++) {
		const descriptor = Reflect.getOwnPropertyDescriptor(key, at)
		if (descriptor === undefined || !Predicate.hasProperty(descriptor, "value")) {
			return undefined
		}
		values.push(descriptor.value)
	}
	return values
}

/** A RowKey's boundary texts, one per comparator, each its codec's text of the RowKey's value at its position. */
const boundaryOf = (
	key: unknown,
	codecs: ReadonlyArray<ScalarCodec>
): Result.Result<ReadonlyArray<ParamText>, CallInputRefused> => {
	const values = keyValues(key, codecs.length)
	if (values === undefined) {
		return refused("anchor")
	}
	const texts: Array<ParamText> = []
	for (const [at, codec] of codecs.entries()) {
		const text = codec.encode(values[at])
		if (!text.ok) {
			return refused("anchor")
		}
		texts.push(text.value)
	}
	return Result.succeed(texts)
}

/**
 * The call an anchor is, with the window's `size`: its kind's template and, for an anchored kind, its RowKey's boundary
 * texts, or, for a positioned one, its position, or its refusal.
 */
const anchorCall = (
	anchor: unknown,
	size: number,
	codecs: ReadonlyArray<ScalarCodec>
): Result.Result<PageCall, CallInputRefused> => {
	const members = ownData(anchor)
	const kind = members?.get("kind")
	if (members === undefined || typeof kind !== "string" || !isAnchorKind(kind)) {
		return refused("anchor")
	}
	const named = anchors[kind]
	switch (named.carries) {
		case "nothing":
			return members.size === 1
				? Result.succeed({ variant: named.variant, size })
				: refused("anchor")
		case "key": {
			const key = carried(members, "key")
			return Option.isSome(key)
				? Result.map(boundaryOf(key.value, codecs), (boundary) => ({
						variant: named.variant,
						size,
						boundary
					}))
				: refused("anchor")
		}
		case "position": {
			const position = carried(members, "position")
			return Option.isSome(position) && isWindowPosition(position.value)
				? Result.succeed({ variant: named.variant, size, position: position.value })
				: refused("anchor")
		}
	}
}

/** The one value an anchor's `members` carry beside its kind, under `name`; none where they hold any other member. */
const carried = (members: ReadonlyMap<string, unknown>, name: string): Option.Option<unknown> =>
	members.size === 2 && members.has(name) ? Option.some(members.get(name)) : Option.none()

/**
 * The call a caller's window is (see the header), its anchor's RowKey written by `codecs`, one per comparator of the
 * page's completed order, or its refusal: a window whose reading throws is refused at `window`, an anchor whose reading
 * throws at `anchor`.
 */
export const windowCall = (
	window: unknown,
	codecs: ReadonlyArray<ScalarCodec>
): Result.Result<PageCall, CallInputRefused> =>
	Result.flatMap(
		readHost(new CallInputRefused({ fault: { kind: "window" } }), () => {
			const read = exactRecord(window, ["anchor", "size"])
			return read === undefined ? refused("window") : Result.succeed(read)
		}),
		(read) => {
			const size = read.get("size")
			return isWindowSize(size)
				? readHost(new CallInputRefused({ fault: { kind: "anchor" } }), () =>
						anchorCall(read.get("anchor"), size, codecs)
					)
				: refused("size")
		}
	)
