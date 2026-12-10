import { regex } from "arkregex"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { documentScope, makeDiagnostic, plainAdvice } from "#model/diagnostic.ts"
import { formatPointer } from "#model/pointer.ts"
import { specSectionUrl } from "#model/spec-section.ts"
import type { Refusal, Where } from "#validate/disagreements.ts"

/**
 * A high surrogate not followed by a low one, or a low surrogate not preceded by a high one.
 */
const loneSurrogate = regex(
	"[\\uD800-\\uDBFF](?![\\uDC00-\\uDFFF])|(?<![\\uD800-\\uDBFF])[\\uDC00-\\uDFFF]",
	"u"
)

/**
 * The uppercase hexadecimal digits of a one-code-point string.
 */
const hexOf = (codePoint: string): string =>
	Str.toUpperCase(Option.getOrElse(Str.codePointAt(0)(codePoint), () => 0).toString(16))

/**
 * One code point as a pointer shows it: a lone surrogate as `\uXXXX`, anything else as itself.
 */
const printableCodePoint = (codePoint: string): string =>
	loneSurrogate.test(codePoint) ? `\\u${Str.padStart(4, "0")(hexOf(codePoint))}` : codePoint

const printable = (text: string): string =>
	Arr.join(Arr.map(Arr.fromIterable(text), printableCodePoint), "")

const pointerOf = (tokens: readonly string[]): string => formatPointer(Arr.map(tokens, printable))

/**
 * The pointer of a property name `key` under `tokens` when the name holds a lone surrogate, with
 * the surrogate shown as `\uXXXX`; none for a well-formed name. The validator library
 * percent-encodes names, which throws on one.
 */
export const surrogateSite = (tokens: readonly string[], key: string): readonly string[] =>
	loneSurrogate.test(key) ? [pointerOf([...tokens, key])] : []

/**
 * A document refusal for one property name that is not well-formed Unicode.
 */
export const surrogateRefusal = (where: Where, pointer: string): Effect.Effect<Refusal> =>
	makeDiagnostic({
		advice: plainAdvice,
		code: "DOC-14/invalid-encoding",
		document: where.document,
		element: "document",
		message: `A property name at ${pointer} holds a lone UTF-16 surrogate, which is not valid Unicode text.`,
		openapi: where.openapi,
		pointer,
		related: [],
		scope: documentScope,
		severity: "refusal",
		specSection: specSectionUrl(where.line, "format")
	}).pipe(Effect.map((diagnostic) => ({ context: [], diagnostic, keywordLocation: "" })))
