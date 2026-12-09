import { Array as Arr, Data, Effect, Option, Order, Record, Result, String as Str } from "effect"
import {
	isJsonPointer,
	isPointerWithin,
	type JsonPointer,
	parsePointerResult
} from "#model/pointer.ts"

/**
 * The part of one validator error the diagnostic layer reads.
 */
export interface ErrorUnit {
	readonly absoluteKeywordLocation: string
	readonly instanceLocation: string
	readonly keyword: string
}

/**
 * The errors at one deepest instance location, at least one, with the ancestor errors that wrap
 * them; the location is its pointer and that pointer's decoded tokens.
 */
export interface ErrorGroup {
	readonly context: readonly ErrorUnit[]
	readonly deepest: Arr.NonEmptyReadonlyArray<ErrorUnit>
	readonly pointer: JsonPointer
	readonly tokens: readonly string[]
}

/**
 * An `instanceLocation` is not `#` followed by a percent-encoded JSON Pointer.
 */
export class InvalidInstanceLocation extends Data.TaggedError("InvalidInstanceLocation")<{
	readonly location: string
}> {}

/**
 * The fragment of an `instanceLocation`: after its `#`, or after the `#*` with which the library
 * marks the location of a property name, as `propertyNames` checks it.
 */
const fragmentOf = (instanceLocation: string): string =>
	Str.slice(Str.startsWith("#*")(instanceLocation) ? 2 : 1)(instanceLocation)

interface Location {
	readonly pointer: JsonPointer
	readonly tokens: readonly string[]
}

/**
 * Strips the `#` (or the `#*` of a property name) and percent-decodes an error's
 * `instanceLocation` into a JSON Pointer and its tokens (design 3.2 Error locations), parsed once
 * here. Custom code: the library reports URI fragments, the model compares pointers.
 */
const decodeLocation = (
	instanceLocation: string
): Effect.Effect<Location, InvalidInstanceLocation> => {
	const invalid = () => new InvalidInstanceLocation({ location: instanceLocation })

	return Str.startsWith("#")(instanceLocation)
		? Effect.try({
				catch: invalid,
				try: () => decodeURIComponent(fragmentOf(instanceLocation))
			}).pipe(
				Effect.filterOrFail(isJsonPointer, invalid),
				Effect.flatMap((pointer) =>
					parsePointerResult(pointer).pipe(
						Result.mapBoth({
							onFailure: invalid,
							onSuccess: (tokens): Location => ({ pointer, tokens })
						}),
						Effect.fromResult
					)
				)
			)
		: Effect.fail(invalid())
}

interface Located extends Location {
	readonly unit: ErrorUnit
}

/** The errors at one location, in the order of their pointers' texts. */
const bucketOrder = Order.mapInput(
	Order.String,
	(items: Arr.NonEmptyReadonlyArray<Located>) => Arr.headNonEmpty(items).pointer
)

/**
 * The errors under their deepest locations. The first deepest location in pointer order that lies
 * within a context error owns it.
 */
const groupLocated = (located: readonly Located[]): readonly ErrorGroup[] => {
	const deepestItems: ReadonlySet<Located> = new Set(
		Arr.filter(
			located,
			(item) =>
				!Arr.some(
					located,
					(other) => other.pointer !== item.pointer && isPointerWithin(item.pointer, other.pointer)
				)
		)
	)
	const buckets = Arr.sort(
		Record.values(Arr.groupBy(deepestItems, (item) => item.pointer)),
		bucketOrder
	)
	const leaves = Arr.map(buckets, Arr.headNonEmpty)
	const ownerOf = (item: Located): Option.Option<Located> =>
		Arr.findFirst(leaves, (other) => isPointerWithin(item.pointer, other.pointer))
	const contextOf = (leaf: Located): readonly ErrorUnit[] =>
		Arr.map(
			Arr.filter(
				located,
				(item) => !deepestItems.has(item) && Option.exists(ownerOf(item), (owner) => owner === leaf)
			),
			(item) => item.unit
		)

	return Arr.map(buckets, (items): ErrorGroup => {
		const leaf = Arr.headNonEmpty(items)

		return {
			context: contextOf(leaf),
			deepest: Arr.map(items, (item) => item.unit),
			pointer: leaf.pointer,
			tokens: leaf.tokens
		}
	})
}

/**
 * Groups errors under their deepest decoded location, in pointer order. An error at a location
 * with a deeper error beneath it is context of the first such deepest location.
 */
export const groupErrors = (
	errors: readonly ErrorUnit[]
): Effect.Effect<readonly ErrorGroup[], InvalidInstanceLocation> =>
	Effect.forEach(errors, (unit) =>
		decodeLocation(unit.instanceLocation).pipe(
			Effect.map((location): Located => ({ ...location, unit }))
		)
	).pipe(Effect.map(groupLocated))
