import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { Option } from "effect"
import type { OptionVocabulary } from "#compiler/plan/common.ts"

/**
 * How grizzle's rows spell an Option: Effect's Option, the public row shape (an attachment stated as an Option, a get's
 * answer). The engine has no runtime Effect, so the shell passes this vocabulary wherever the engine builds or reads
 * one: every decoder it binds, a records' insert of found rows the DSL's recordsFacts and a served login's recordedOf
 * work out. It loads Effect's Option alone, so the authoring entry loads it beside the DSL.
 */

/** A Some, as Effect's own constructor builds it. */
const someOf = <A>(value: A): Option.Some<A> => {
	const option = Option.some(value)
	if (Option.isSome(option)) {
		return option
	}
	return defect("Option.some answered a None")
}

/** The None, as Effect's own constructor builds it. */
const noneOf = (): Option.None<never> => {
	const option = Option.none()
	if (Option.isNone(option)) {
		return option
	}
	return defect("Option.none answered a Some")
}

/** A value as the Option it is: the values it holds, a Some's one and none of a None; none where it is no Option. */
const readOf = (value: unknown): ReadonlyArray<unknown> | undefined =>
	Option.isOption(value) ? Option.toArray(value) : undefined

/** Effect's Option as grizzle's rows spell it (core/decoder.ts OptionVocabulary). */
export const rowOptions: OptionVocabulary = Object.freeze({
	some: someOf,
	none: noneOf(),
	read: readOf
})
