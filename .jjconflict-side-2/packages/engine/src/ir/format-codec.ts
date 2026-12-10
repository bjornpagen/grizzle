/**
 * The one codec of every file grizzle's format writes (snapshot.json, manifest.json, a migration's meta.json, a served
 * file) and of a Description's JSON form: the canonical form (core/canonical.ts encode) writes each IR carrier under
 * its tag, and this reads every one of those tags back into its carrier, so a file a generate wrote is a file the next
 * generate, check, drift or application reads. No reader of a written file chooses its revivers: each reads through
 * `decodeFormatted`, `decodeFormat` or `reviveFormat`, which hold every tag the encoder writes beside the kernel's own
 * (a bigint's `n`, a float word's `f`).
 *
 * A file that records its format (core/format.ts FormattedFile) is read through its envelope (core/formatted.ts
 * formattedValue) before any tag of it is revived (`decodeFormatted`).
 */
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { fromJson, parsedJson, type Revivers } from "#compiler/core/canonical.ts"
import { type CompileError, malformedArtifact } from "#compiler/core/errors.ts"
import type { FormattedFile } from "#compiler/core/format.ts"
import { type Formatted, formattedValue } from "#compiler/core/formatted.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { MoneyText, moneyTag, VectorText, vectorTag } from "#compiler/ir/carriers.ts"
import { DecimalText, decimalTag } from "#compiler/ir/decimal.ts"

/** A payload its carrier's `parse` reads, or the refusal of a text no encoding of `what` wrote. */
const parsed = <A>(
	payload: string,
	parse: (payload: string) => A | undefined,
	what: string
): Result.Result<A, CompileError> => {
	const value = parse(payload)
	return value === undefined
		? Result.err(malformedArtifact("canonical", [], `the canonical text of ${what}`))
		: Result.ok(value)
}

/**
 * The reviver of every carrier tag the canonical form writes: a decimal's (DecimalText, scalar/values' Numeric), a
 * money amount's (MoneyText, Money) and a vector's (VectorText, a host Float32Array), each read back as the IR's
 * carrier of its one text, which encodes as the value it was written from.
 */
const formatRevivers: Revivers = {
	[decimalTag]: (payload) => parsed(payload, (t) => DecimalText.parse(t), "an exact decimal"),
	[moneyTag]: (payload) => parsed(payload, (t) => MoneyText.parse(t), "a money amount"),
	[vectorTag]: (payload) => parsed(payload, (t) => VectorText.parse(t), "a vector")
}

/** A written file's text read back: its JSON parsed, every canonical tag revived. */
export const decodeFormat = (text: TextChunks): Result.Result<unknown, CompileError> =>
	Result.flatMap(parsedJson(text), reviveFormat)

/** A written value's JSON form read back, every canonical tag revived. */
export const reviveFormat = (value: unknown): Result.Result<unknown, CompileError> =>
	fromJson(value, formatRevivers)

/**
 * A formatted file's text read: its JSON parsed, refused by its envelope (core/formatted.ts formattedValue) before any
 * tag of it is revived, then every canonical tag revived (`reviveFormat`).
 */
export const decodeFormatted = <F extends FormattedFile>(
	file: F,
	text: TextChunks
): Result.Result<Formatted<F>, CompileError> =>
	Result.flatMap(parsedJson(text), (json) => decodeFormattedJson(file, json))

/** A formatted file's parsed JSON read (`decodeFormatted`): refused by its envelope before any tag of it is revived. */
export const decodeFormattedJson = <F extends FormattedFile>(
	file: F,
	json: unknown
): Result.Result<Formatted<F>, CompileError> =>
	Result.flatMap(formattedValue(file, json), (envelope) =>
		Result.map(reviveFormat(envelope), (revived) => trusted<Formatted<F>>(revived))
	)

/** A written file's text parsed as JSON, no tag revived: what a reader reads a file's format member of first. */
export const parsedFormat = (text: TextChunks): Result.Result<unknown, CompileError> =>
	parsedJson(text)
