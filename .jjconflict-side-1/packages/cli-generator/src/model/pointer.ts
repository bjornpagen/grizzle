import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { regex } from "arkregex"
import {
	Array as Arr,
	Brand,
	Data,
	Effect,
	JsonPointer,
	Option,
	Predicate,
	Record,
	Result,
	String as Str
} from "effect"

/** A non-empty pointer that does not start with `/`. */
class MissingLeadingSlash extends Data.TaggedError("MissingLeadingSlash") {
	override get message(): string {
		return "a non-empty pointer starts with /"
	}
}

/** A `~` not followed by `0` or `1`. */
class InvalidEscape extends Data.TaggedError("InvalidEscape") {
	override get message(): string {
		return "a ~ is followed by 0 or 1"
	}
}

/** A fragment whose percent-encoding does not decode. */
class InvalidPercentEscape extends Data.TaggedError("InvalidPercentEscape") {
	override get message(): string {
		return "the fragment's percent-encoding does not decode"
	}
}

/** A fragment pointer that does not start with `#`. */
class MissingHash extends Data.TaggedError("MissingHash") {
	override get message(): string {
		return "a fragment pointer starts with #"
	}
}

/**
 * The pointer or fragment text is not valid RFC 6901 syntax, by its reason.
 */
export class PointerSyntaxError extends Data.TaggedError("PointerSyntaxError")<{
	readonly pointer: string
	readonly reason: InvalidEscape | InvalidPercentEscape | MissingHash | MissingLeadingSlash
}> {}

/**
 * An object has no own member for a pointer token.
 */
export class PointerMemberNotFound extends Data.TaggedError("PointerMemberNotFound")<{
	readonly pointer: string
	readonly token: string
}> {}

/**
 * An array index token is not a valid index into the array.
 */
export class PointerIndexOutOfRange extends Data.TaggedError("PointerIndexOutOfRange")<{
	readonly pointer: string
	readonly token: string
}> {}

/**
 * A token tried to descend into a scalar.
 */
export class PointerNotContainer extends Data.TaggedError("PointerNotContainer")<{
	readonly pointer: string
	readonly token: string
}> {}

export type PointerEvalError = PointerMemberNotFound | PointerIndexOutOfRange | PointerNotContainer

/**
 * Escapes one reference token (`~` to `~0`, `/` to `~1`).
 */
export const escapeToken = (token: string): string => JsonPointer.escapeToken(token)

/**
 * What `parsePointer` accepts: the empty pointer or `/`-led reference tokens, each token any
 * characters but `/` and `~`, or the escapes `~0` and `~1`.
 */
const pointerPattern = regex("^(?:/(?:[^/~]|~[01])*)*$", "u")

/**
 * What `parsePointer` accepts, less the empty pointer.
 */
export const nonEmptyPointerPattern = regex("^(?:/(?:[^/~]|~[01])*)+$", "u")

const invalidEscape = regex("~(?![01])", "u")

/**
 * Unescapes one reference token; a `~` not followed by `0` or `1` fails.
 */
export const unescapeTokenResult = (token: string): Result.Result<string, PointerSyntaxError> =>
	invalidEscape.test(token)
		? Result.fail(new PointerSyntaxError({ pointer: token, reason: new InvalidEscape() }))
		: Result.succeed(JsonPointer.unescapeToken(token))

/**
 * Unescapes one reference token; a `~` not followed by `0` or `1` fails.
 */
export const unescapeToken = (token: string): Effect.Effect<string, PointerSyntaxError> =>
	Effect.suspend(() => Effect.fromResult(unescapeTokenResult(token)))

const tokensAfterSlash = (pointer: string): Result.Result<readonly string[], PointerSyntaxError> =>
	Result.mapError(
		Result.all(Arr.map(Str.split(Str.slice(1)(pointer), "/"), unescapeTokenResult)),
		() => new PointerSyntaxError({ pointer, reason: new InvalidEscape() })
	)

/**
 * Parses a pointer string into unescaped tokens.
 */
export const parsePointerResult = (
	pointer: string
): Result.Result<readonly string[], PointerSyntaxError> => {
	if (Str.isEmpty(pointer)) {
		return Result.succeed([])
	}

	return Str.startsWith("/")(pointer)
		? tokensAfterSlash(pointer)
		: Result.fail(new PointerSyntaxError({ pointer, reason: new MissingLeadingSlash() }))
}

/**
 * Parses a pointer string into unescaped tokens.
 */
export const parsePointer = (
	pointer: string
): Effect.Effect<readonly string[], PointerSyntaxError> =>
	Effect.suspend(() => Effect.fromResult(parsePointerResult(pointer)))

/** An RFC 6901 JSON Pointer: the empty pointer or `/`-led reference tokens, each escaped. */
export type JsonPointer = string & Brand.Brand<"JsonPointer">

/** Whether a text is a JsonPointer. */
export const isJsonPointer = (text: string): text is JsonPointer => pointerPattern.test(text)

/** A pointer this module builds from escaped tokens, which is one by construction. */
const builtPointer = Brand.nominal<JsonPointer>()

/** The unescaped tokens of a pointer, which parses by construction. */
export const pointerTokens = (pointer: JsonPointer): readonly string[] =>
	Str.isEmpty(pointer)
		? []
		: Arr.map(Str.split(Str.slice(1)(pointer), "/"), (token) => JsonPointer.unescapeToken(token))

/** The pointer to a document's root. */
export const rootPointer: JsonPointer = builtPointer("")

/**
 * The pointer to member or index `token` of the node at `pointer`: the token escaped, so the pointer names exactly that
 * member whatever `/` or `~` it holds.
 */
export const childPointer = (pointer: JsonPointer, token: string): JsonPointer =>
	builtPointer(`${pointer}/${escapeToken(token)}`)

/**
 * The pointer of the node that holds the node at `pointer`, none for the root. A pointer cut before its last `/` is a
 * pointer.
 */
export const parentPointer = (pointer: JsonPointer): Option.Option<JsonPointer> =>
	Option.map(Str.lastIndexOf("/")(pointer), (index) => builtPointer(Str.slice(0, index)(pointer)))

/** The pointers of the nodes that hold the node at `pointer`, nearest first, the root last; none for the root. */
export const ancestorPointers = (pointer: JsonPointer): readonly JsonPointer[] =>
	Option.match(parentPointer(pointer), {
		onNone: () => [],
		onSome: (parent) => [parent, ...ancestorPointers(parent)]
	})

/** The pointer `below` names under the node at `pointer`: their tokens in turn. */
export const appendPointer = (pointer: JsonPointer, below: JsonPointer): JsonPointer =>
	builtPointer(`${pointer}${below}`)

/**
 * Whether `pointer` is `ancestor` or lies below it, by string prefix at a `/` boundary.
 */
export const isPointerWithin = (ancestor: JsonPointer, pointer: JsonPointer): boolean =>
	pointer === ancestor || Str.startsWith(`${ancestor}/`)(pointer)

/**
 * The pointer at `to` read from `from` instead of `home`, when `to` is `home` or lies below it: its tokens past `home`'s
 * appended to `from`. None when `to` lies outside `home`.
 */
export const rebasedPointer = (
	from: JsonPointer,
	home: JsonPointer,
	to: JsonPointer
): Option.Option<JsonPointer> =>
	isPointerWithin(home, to)
		? Option.some(builtPointer(`${from}${Str.slice(home.length)(to)}`))
		: Option.none()

/**
 * Formats tokens as a pointer string.
 */
export const formatPointer = (tokens: readonly string[]): JsonPointer =>
	builtPointer(
		Arr.join(
			Arr.map(tokens, (token) => `/${escapeToken(token)}`),
			""
		)
	)

/**
 * Parses a URI-fragment pointer (`#/a%25b`) into unescaped tokens.
 */
export const parseFragmentResult = (
	fragment: string
): Result.Result<readonly string[], PointerSyntaxError> => {
	if (!Str.startsWith("#")(fragment)) {
		return Result.fail(new PointerSyntaxError({ pointer: fragment, reason: new MissingHash() }))
	}

	return Result.try({
		catch: () => new PointerSyntaxError({ pointer: fragment, reason: new InvalidPercentEscape() }),
		try: () => decodeURIComponent(Str.slice(1)(fragment))
	}).pipe(
		Result.flatMap((decoded) =>
			Result.mapError(
				parsePointerResult(decoded),
				(failure) => new PointerSyntaxError({ pointer: fragment, reason: failure.reason })
			)
		)
	)
}

/**
 * Parses a URI-fragment pointer (`#/a%25b`) into unescaped tokens.
 */
export const parseFragment = (
	fragment: string
): Effect.Effect<readonly string[], PointerSyntaxError> =>
	Effect.suspend(() => Effect.fromResult(parseFragmentResult(fragment)))

const arrayIndex = regex("^(?:0|[1-9][0-9]*)$", "u")

/**
 * The member `token` names in `current`, the node at `pointer`'s parent: an array item by its
 * canonical decimal index, an object's own member, and nothing inside a scalar.
 */
const stepResult = (
	current: Json,
	token: string,
	pointer: string
): Result.Result<Json, PointerEvalError> => {
	if (Arr.isArray<Json>(current)) {
		return Result.fromOption(
			arrayIndex.test(token) ? Arr.get(current, Number(token)) : Option.none(),
			() => new PointerIndexOutOfRange({ pointer, token })
		)
	}

	return Predicate.isObject(current)
		? Result.fromOption(
				Record.get(current, token),
				() => new PointerMemberNotFound({ pointer, token })
			)
		: Result.fail(new PointerNotContainer({ pointer, token }))
}

/**
 * Evaluates tokens against a JSON value through own members only.
 */
export const evaluateTokensResult = (
	value: Json,
	tokens: readonly string[]
): Result.Result<Json, PointerEvalError> =>
	Arr.reduce(
		tokens,
		Result.succeed<Json>(value),
		(reached: Result.Result<Json, PointerEvalError>, token, index) =>
			Result.flatMap(reached, (current) =>
				stepResult(current, token, formatPointer(Arr.take(tokens, index + 1)))
			)
	)

/**
 * Evaluates tokens against a JSON value through own members only.
 */
export const evaluateTokens = (
	value: Json,
	tokens: readonly string[]
): Effect.Effect<Json, PointerEvalError> =>
	Effect.suspend(() => Effect.fromResult(evaluateTokensResult(value, tokens)))

/**
 * Evaluates a pointer string against a JSON value.
 */
export const evaluatePointerResult = (
	value: Json,
	pointer: string
): Result.Result<Json, PointerSyntaxError | PointerEvalError> =>
	Result.flatMap(parsePointerResult(pointer), (tokens) => evaluateTokensResult(value, tokens))

/**
 * Evaluates a pointer string against a JSON value.
 */
export const evaluatePointer = (
	value: Json,
	pointer: string
): Effect.Effect<Json, PointerSyntaxError | PointerEvalError> =>
	Effect.suspend(() => Effect.fromResult(evaluatePointerResult(value, pointer)))

/**
 * Evaluates a URI-fragment pointer against a JSON value.
 */
export const evaluateFragmentResult = (
	value: Json,
	fragment: string
): Result.Result<Json, PointerSyntaxError | PointerEvalError> =>
	Result.flatMap(parseFragmentResult(fragment), (tokens) => evaluateTokensResult(value, tokens))

/**
 * Evaluates a URI-fragment pointer against a JSON value.
 */
export const evaluateFragment = (
	value: Json,
	fragment: string
): Effect.Effect<Json, PointerSyntaxError | PointerEvalError> =>
	Effect.suspend(() => Effect.fromResult(evaluateFragmentResult(value, fragment)))
