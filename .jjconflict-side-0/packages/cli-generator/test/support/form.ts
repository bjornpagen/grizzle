import { regex } from "arkregex"
import { Array as Arr, Option, String as Str } from "effect"

/** A pair of a form or a query, its name and its value decoded. */
export type Pair = readonly [name: string, value: string]

/**
 * The pairs of `&`-joined `name=value` text, each component decoded by `decode`: split at each `&`, empty sequences
 * skipped, each split at its first `=`, one without an `=` a name with the empty value.
 */
const pairsOfText = (text: string, decode: (component: string) => string): ReadonlyArray<Pair> =>
	Arr.map(Arr.filter(Str.split("&")(text), Str.isNonEmpty), (sequence): Pair =>
		Option.match(Str.indexOf("=")(sequence), {
			onNone: () => [decode(sequence), ""],
			onSome: (at) => [decode(Str.slice(0, at)(sequence)), decode(Str.slice(at + 1)(sequence))]
		})
	)

/** A percent triplet, or a run of text holding none. */
const percentToken = regex("%[0-9A-Fa-f]{2}|%|[^%]+", "gu")

/**
 * A component's percent-decoding as the WHATWG URL Standard defines it: each percent triplet its byte, every other
 * character its UTF-8 bytes, the bytes read as UTF-8 without failure (Node's decoder, which the form's body is read by
 * too), so a triplet no UTF-8 sequence holds reads as U+FFFD, as a server reads it. A triplet passed raw under `allowReserved` may spell any byte.
 */
const percentDecode = (component: string): string =>
	Buffer.concat(
		Arr.map(Arr.fromIterable(Str.matchAll(percentToken)(component)), ([token]) =>
			token.length === 3 && Str.startsWith("%")(token)
				? Buffer.from([Number.parseInt(Str.slice(1)(token), 16)])
				: Buffer.from(token, "utf8")
		)
	).toString("utf8")

/** A form component as the WHATWG URL Standard reads it: each `+` a space, then its percent-decoding. */
const formComponent = (component: string): string =>
	percentDecode(Str.replaceAll("+", " ")(component))

/**
 * A form body's pairs: its bytes read as UTF-8, then as `application/x-www-form-urlencoded` by the WHATWG URL Standard,
 * where a `+` is a space.
 */
export const formPairs = (body: Uint8Array): ReadonlyArray<Pair> =>
	pairsOfText(Buffer.from(body).toString("utf8"), formComponent)

/**
 * A request target's query pairs, none without a `?`: the text after it percent-decoded, a `+` a plus, so a query
 * that writes `+` for a space reads as the plus it says.
 */
export const queryPairs = (target: string): ReadonlyArray<Pair> =>
	Option.match(Str.indexOf("?")(target), {
		onNone: () => [],
		onSome: (at) => pairsOfText(Str.slice(at + 1)(target), percentDecode)
	})
