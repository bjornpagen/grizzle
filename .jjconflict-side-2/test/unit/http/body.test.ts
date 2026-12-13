/**
 * An HTTP call's body is read as the JSON it spells (http/request.ts bodyJson): its bytes are the UTF-8 they are
 * (grizzle-text decode.ts), so a body that is JSON as written is its value, and any other is refused as an `input`, before any
 * SQL: a body after a byte order mark is no JSON text (RFC 8259 section 8.1: a sender must not add one), and grizzle's
 * clients send none, so it is refused, never read as the JSON after the mark; a body that is no UTF-8 is refused too.
 *
 * - Property: over every body of a box, a JSON value of each kind written bare, after a byte order mark, before one,
 *   inside spaces, after a byte order mark inside spaces, or after a byte no UTF-8 holds, the body is read exactly when
 *   JSON.parse admits its text as written, as the value it parses to, and is otherwise an `input` refusal. Oracle:
 *   JSON.parse over the body's text itself, which no decoding precedes, and bytes no UTF-8 holds refused.
 *
 * Features: a body read, a body refused, a byte order mark before the JSON, a body that is no UTF-8.
 *
 * A body is read as it streams, never past the most a body holds: the fewer of the longest message PostgreSQL reads
 * and the longest string the engine builds. A body longer than that is refused as an `input` at the chunk that passes
 * it, the stream cancelled and its rest never pulled, so no body is held whole past the bound, and none reaches a
 * decode whose string the engine could not build, which would throw where it is refused.
 *
 * - Property: over every chunk size of a box (64 KiB, 1 MiB, 16 MiB) and every overrun (the bound passed by the last
 *   chunk, by one chunk more, or by several), a stream of one shared chunk repeated (no byte of it allocated per pull)
 *   is refused as an `input`, cancelled, and pulled no further than the chunk that passed the bound. Oracle: the
 *   fewer of messageMaxBytes and the running engine's own longest string, node:buffer's constants.MAX_STRING_LENGTH
 *   (body.fixtures.ts bodyBound).
 *
 * Features: the bound passed by the last chunk, the bound passed with chunks left.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Exit, Formatter, Option } from "effect"
import { bodyJson } from "#http/request.ts"
import {
	type BodyFeature,
	type BoundFeature,
	bodyBound,
	bodyOf,
	boundedStream,
	type Overrun,
	opened,
	parsedAsWritten,
	textOf,
	type ValueKind,
	valueText,
	type Wrapping
} from "#test/unit/http/body.fixtures.ts"

/** An HTTP call's body is read exactly when its bytes are UTF-8 spelling JSON as written, and is an input refusal otherwise. */
export const anHTTPCallsBodyIsReadExactlyWhenItsBytesAreUTF8SpellingJSONAsWrittenAndIsAnInputRefusalOtherwise =
	property.exhaust(
		finite(
			(source) =>
				[
					source.draw(element<ValueKind>(["null", "true", "number", "string", "array", "object"])),
					source.draw(
						element<Wrapping>([
							"bare",
							"mark before",
							"mark after",
							"spaces",
							"mark before spaces",
							"a byte no UTF-8 holds before"
						])
					)
				] as const
		),
		{
			needs: {},
			situations: [
				"a body read",
				"a body refused",
				"a byte order mark before the JSON",
				"a body that is no UTF-8"
			] satisfies ReadonlyArray<Reached<BodyFeature>>,
			check:
				(_, c: Case<BodyFeature>) =>
				([kind, wrapping]) =>
					Effect.gen(function* () {
						const value = valueText[kind]
						if (wrapping === "mark before" || wrapping === "mark before spaces") {
							c.note("a byte order mark before the JSON")
						}
						if (wrapping === "a byte no UTF-8 holds before") {
							c.note("a body that is no UTF-8")
						}
						const expected = Option.flatMap(textOf(wrapping, value), parsedAsWritten)
						const read = yield* Effect.exit(
							bodyJson(
								opened,
								new Request("http://grizzle.test/server/app/member", {
									method: "POST",
									body: bodyOf(wrapping, value)
								})
							)
						)
						c.note(Option.isSome(expected) ? "a body read" : "a body refused")
						assert.deepEqual(
							{
								value: Exit.isSuccess(read) ? Option.some(read.value.json) : Option.none(),
								refused: read.pipe(
									Exit.findErrorOption,
									Option.map((e): string => e._tag)
								)
							},
							Option.match(expected, {
								onNone: () => ({ value: Option.none(), refused: Option.some("input") }),
								onSome: (parsed) => ({ value: Option.some(parsed), refused: Option.none() })
							}),
							`the body ${Formatter.format(wrapping)} of ${value}`
						)
					}),
			oracle: {
				kind: "specification",
				name: "JSON.parse over the body's text itself, which no decoding precedes; bytes no UTF-8 holds refused"
			},
			box: "every JSON value kind by every wrapping of its text",
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/http/request.ts",
					original: "\t\tconst text = utf8Text(bytes)",
					replacement: '\t\tconst text = new TextDecoder("utf-8", { fatal: true }).decode(bytes)',
					why: "The body is read through a TextDecoder of its own, fatal but stripping a leading byte order mark, as it was, so {} after U+FEFF is read as {}."
				},
				{
					file: "packages/text/src/decode.ts",
					original:
						'const strict = (): TextDecoder => new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })',
					replacement:
						'const strict = (): TextDecoder => new TextDecoder("utf-8", { fatal: true })',
					why: "The one decoder strips a leading byte order mark, so a body of JSON after U+FEFF is read as that JSON."
				}
			]
		}
	)

/**
 * A body longer than the most a body holds (the fewer of messageMaxBytes and the engine's longest string) is refused as
 * an input at the chunk that passes it, its stream cancelled, never read whole nor decoded.
 */
export const aBodyLongerThanTheMostABodyHoldsIsRefusedAsAnInputAtTheChunkThatPassesItItsRestNeverRead =
	property.exhaust(
		finite(
			(source) =>
				[
					source.draw(element([2 ** 16, 2 ** 20, 2 ** 24] as const)),
					source.draw(element<Overrun>(["last chunk", "one chunk more", "several chunks more"]))
				] as const
		),
		{
			needs: {},
			situations: [
				"the bound passed by the last chunk",
				"the bound passed with chunks left"
			] satisfies ReadonlyArray<Reached<BoundFeature>>,
			check:
				(_, c: Case<BoundFeature>) =>
				([chunkBytes, overrun]) =>
					Effect.gen(function* () {
						c.note(
							overrun === "last chunk"
								? "the bound passed by the last chunk"
								: "the bound passed with chunks left"
						)
						const body = boundedStream(chunkBytes, overrun)
						const read = yield* Effect.exit(
							bodyJson(
								opened,
								new Request("http://grizzle.test/server/app/member", {
									method: "POST",
									body: body.stream,
									duplex: "half"
								})
							)
						)
						assert.deepEqual(
							{
								refused: read.pipe(
									Exit.findErrorOption,
									Option.map((e): string => e._tag)
								),
								cancelled: body.cancelled(),
								stoppedAtTheBound: body.pulled() - chunkBytes <= bodyBound
							},
							{ refused: Option.some("input"), cancelled: true, stoppedAtTheBound: true },
							`a body of ${chunkBytes}-byte chunks, ${overrun} past the bound`
						)
					}),
			oracle: {
				kind: "specification",
				name: "the fewer of messageMaxBytes and the running engine's longest string, node:buffer's constants.MAX_STRING_LENGTH"
			},
			box: "every chunk size of 64 KiB, 1 MiB and 16 MiB by every overrun of the bound",
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/http/request.ts",
					original:
						"\t\t\t\t\t\treturn held.length > bodyMaxBytes ? Effect.fail(overlong()) : Effect.succeed(held)",
					replacement: "\t\t\t\t\t\treturn Effect.succeed(held)",
					why: "A body is read whole, whatever its length: a client holds as much of the server's memory as it sends."
				},
				{
					file: "packages/grizzle/src/http/request.ts",
					original: "const bodyMaxBytes = Math.min(messageMaxBytes, maxStringLength)",
					replacement: "const bodyMaxBytes = messageMaxBytes",
					why: "A body is bounded by PostgreSQL's message alone, as it was at 8b4b73a3: one past the engine's longest string is read whole and its decode throws RangeError, a defect that ends the connection, never an input refusal."
				}
			]
		}
	)
