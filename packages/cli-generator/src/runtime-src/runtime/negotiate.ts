import { regex } from "arkregex"
import { Array as Arr, Effect, Option, Record as Rec, String as Str } from "effect"
import { Flag } from "effect/cli"
import { Headers } from "effect/http"
import { flagSubject, UsageError } from "#domain/errors.ts"
import { isJsonFamily, mediaEssence as essence } from "#runtime/sequential.ts"

/**
 * An operation's declared media: request keys, and response keys per response key, in document
 * order. `refused` lists, per request key, the body properties refused at `field` scope (design
 * 8.5), a key for each request key that refuses one. It is the one list the form serializer's `--body` guard reads.
 */
export interface MediaDeclaration {
	readonly refused: { readonly [requestKey: string]: readonly string[] }
	readonly request: readonly string[]
	readonly responses: { readonly [responseKey: string]: readonly string[] }
}

/**
 * The declared request key, and the type sent in `Content-Type` (the operator's concrete type for a
 * range key).
 */
export interface RequestMedia {
	readonly contentType: string
	readonly key: string
}

const contentTypeFlagName = "--content-type"

const acceptFlagName = "--accept"

/**
 * A concrete media type, as an RFC 9110 token pair. No `*`, no parameters, nothing a header could
 * not carry. `major` is the type before the `/`.
 */
const concreteType = regex("^(?<major>[!#$%&'+.^_`|~0-9a-z-]+)/[!#$%&'+.^_`|~0-9a-z-]+$", "u")

/**
 * A concrete media type and its major type, read once from a text `concreteType` matches.
 */
interface Concrete {
	readonly major: string
	readonly type: string
}

const concreteOf = (text: string): Option.Option<Concrete> =>
	Option.map(Option.fromNullOr(concreteType.exec(text)), (match) => ({
		major: match.groups.major,
		type: text
	}))

/**
 * Plain optional strings: the declared choices are listed in help, and a refused value is never
 * echoed.
 */
/**
 * What the operator said of a media type: nothing, so the operation's declaration decides it, or the one type
 * `--content-type` or `--accept` names, as given.
 */
export type MediaChoice =
	| { readonly _tag: "Declared" }
	| { readonly _tag: "Named"; readonly value: string }

/**
 * The choice of an operation that has no `--accept`, or of a run that gave none: its declaration decides.
 */
export const byDeclaration: MediaChoice = { _tag: "Declared" }

const named = (value: string): MediaChoice => ({ _tag: "Named", value })

const mediaFlag = (name: string) =>
	Flag.String(name).pipe(
		Flag.optional,
		Flag.map(Option.match({ onNone: () => byDeclaration, onSome: named }))
	)

export const contentTypeFlag = mediaFlag("content-type")

export const acceptFlag = mediaFlag("accept")

const isRange = (key: string): boolean => Str.endsWith("/*")(essence(key))

const rangeMatches = (range: string, concrete: Concrete): boolean =>
	range === "*/*" || range === `${concrete.major}/*`

/**
 * The declared key a concrete type falls under: exact, then `type/*`, then `*` over `*`.
 */
const matchDeclared = (declared: readonly string[], concrete: Concrete): Option.Option<string> =>
	Arr.findFirst(declared, (key) => essence(key) === concrete.type).pipe(
		Option.orElse(() =>
			Arr.findFirst(
				declared,
				(key) => essence(key) !== "*/*" && isRange(key) && rangeMatches(essence(key), concrete)
			)
		),
		Option.orElse(() => Arr.findFirst(declared, (key) => essence(key) === "*/*"))
	)

const refuse = (flag: string, reason: string) =>
	Effect.fail(new UsageError({ subject: flagSubject(flag), message: `${flag} ${reason}` }))

const folded = (value: string): string => Str.toLowerCase(Str.trim(value))

/**
 * `--content-type` chooses among the declared request keys; the default is the first JSON-family
 * key, else the first key. A range key needs a concrete `--content-type` inside it. A refused value
 * is never echoed.
 */
export const selectRequestMedia = (
	media: MediaDeclaration,
	chosen: MediaChoice
): Effect.Effect<RequestMedia, UsageError> =>
	Option.match(Arr.head(media.request), {
		onNone: () =>
			refuse(contentTypeFlagName, "does not apply: the operation declares no request media"),
		onSome: (first) => {
			switch (chosen._tag) {
				case "Declared": {
					const key =
						media.request.length === 1
							? first
							: Option.getOrElse(Arr.findFirst(media.request, isJsonFamily), () => first)

					return isRange(key)
						? refuse(contentTypeFlagName, "must name a concrete media type for this operation")
						: Effect.succeed({ contentType: key, key })
				}
				case "Named": {
					return concreteOf(folded(chosen.value)).pipe(
						Option.flatMap((concrete) =>
							Option.map(matchDeclared(media.request, concrete), (key) => ({
								contentType: isRange(key) ? concrete.type : key,
								key
							}))
						),
						Option.match({
							onNone: () =>
								refuse(contentTypeFlagName, "names a media type this operation does not declare"),
							onSome: Effect.succeed
						})
					)
				}
			}
		}
	})

/**
 * The `Accept` value: the declared response media in document order, once each, narrowed to the
 * JSON family where JSON and other alternatives coexist, or the one `--accept` names. `None` when
 * no response declares content.
 */
export const accept = (
	media: MediaDeclaration,
	chosen: MediaChoice
): Effect.Effect<Option.Option<string>, UsageError> => {
	const declared = Arr.dedupe(Arr.flatten(Rec.values(media.responses)))

	switch (chosen._tag) {
		case "Declared": {
			const json = Arr.filter(declared, isJsonFamily)
			const listed = json.length > 0 && json.length < declared.length ? json : declared

			return Effect.succeed(
				Arr.isReadonlyArrayNonEmpty(listed) ? Option.some(Arr.join(listed, ", ")) : Option.none()
			)
		}
		case "Named": {
			return concreteOf(folded(chosen.value)).pipe(
				Option.filter((concrete) => Option.isSome(matchDeclared(declared, concrete))),
				Option.match({
					onNone: () =>
						refuse(acceptFlagName, "names a media type this operation does not declare"),
					onSome: (concrete) => Effect.succeedSome(concrete.type)
				})
			)
		}
	}
}

/**
 * The media key a response body dispatched to: the most specific declared key its `Content-Type` matches
 * (`Dispatched`), or none, where no declared key matches or the response carries no type (`Undispatched`), and the
 * body is output as raw bytes.
 */
export type BodyMedia =
	| { readonly _tag: "Undispatched" }
	| { readonly _tag: "Dispatched"; readonly key: string }

/**
 * The most specific declared response key for a response's `Content-Type`, read from its headers.
 */
export const dispatchResponse = (
	declared: readonly string[],
	headers: Headers.Headers
): BodyMedia =>
	Headers.get(headers, "content-type").pipe(
		Option.map(essence),
		Option.flatMap(concreteOf),
		Option.flatMap((concrete) => matchDeclared(declared, concrete)),
		Option.match({
			onNone: (): BodyMedia => ({ _tag: "Undispatched" }),
			onSome: (key) => ({ _tag: "Dispatched", key })
		})
	)
