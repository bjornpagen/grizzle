/**
 * The one codec of every file grizzle's format writes (snapshot.json, manifest.json, a migration's meta.json, a served
 * file) and of a Description's JSON form: the canonical form (core/canonical.ts encode) writes each IR carrier under
 * its tag, and this reads every one of those tags back into its carrier, so a file a generate wrote is a file the next
 * generate, check, drift or application reads. No reader of a written file chooses its revivers: each reads through
 * `decodeFormat` or `reviveFormat`, which hold every tag the encoder writes beside the kernel's own (a bigint's `n`, a
 * float word's `f`).
 */
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { decode, fromJson, type Revivers } from "#compiler/core/canonical.ts"
import { type CompileError, malformedArtifact } from "#compiler/core/errors.ts"
import { MoneyText, moneyTag, VectorText, vectorTag } from "#compiler/ir/carriers.ts"
import { DecimalText, decimalTag } from "#compiler/ir/decimal.ts"

/** A payload its carrier parsed, or the refusal of a text no encoding of `what` wrote. */
const parsed = <A>(value: A | undefined, what: string): Result.Result<A, CompileError> =>
	value === undefined
		? Result.err(malformedArtifact("canonical", [], `the canonical text of ${what}`))
		: Result.ok(value)

/**
 * The reviver of every carrier tag the canonical form writes: a decimal's (DecimalText, scalar/values' Numeric), a
 * money amount's (MoneyText, Money) and a vector's (VectorText, a host Float32Array), each read back as the IR's
 * carrier of its one text, which encodes as the value it was written from.
 */
const formatRevivers: Revivers = {
	[decimalTag]: (payload) => parsed(DecimalText.parse(payload), "an exact decimal"),
	[moneyTag]: (payload) => parsed(MoneyText.parse(payload), "a money amount"),
	[vectorTag]: (payload) => parsed(VectorText.parse(payload), "a vector")
}

/** A written file's text read back: its JSON parsed, every canonical tag revived. */
export const decodeFormat = (text: TextChunks): Result.Result<unknown, CompileError> =>
	decode(text, formatRevivers)

/** A written value's JSON form read back, every canonical tag revived. */
export const reviveFormat = (value: unknown): Result.Result<unknown, CompileError> =>
	fromJson(value, formatRevivers)
