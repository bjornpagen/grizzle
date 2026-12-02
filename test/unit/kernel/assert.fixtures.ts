/** What the properties of assert.test.ts read: its spaces, models and helpers. */

import { AssertionError } from "@bjornpagen/testing/assert"
import { aimed, type Aimed, boolean, element, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Result } from "effect"
import { CompileError, type CompileReasonTag, prose, type ProseTag } from "#compiler/core/errors.ts"
import { SourceLoc } from "#compiler/core/loc.ts"

/**
 * What a thunk does: return, throw a located refusal or a collision (two CompileError variants), throw a look-alike
 * (an Error carrying a reason field, no CompileError), or throw a plain Error.
 */
const thunkOutcomes = ["returns", "a refusal", "a collision", "a look-alike", "an Error"] as const

/** The reasons whose one fact is a sentence, each a located refusal a test plants. */
const proseTags: Arr.NonEmptyReadonlyArray<ProseTag> = [
	"MalformedDescription",
	"UnsupportedOperation",
	"UnsupportedLawFamily",
	"MissingDiscriminant",
	"AttachedParentUnbound",
	"AttachedPage",
	"DescribedHeadingMismatch",
	"DomainLiteral"
]

/** Every reason a planted thunk names: the located ones and the collision. */
const namedTags: Arr.NonEmptyReadonlyArray<CompileReasonTag> = [...proseTags, "IdentifierCollision"]

type ThunkOutcome = (typeof thunkOutcomes)[number]

/**
 * The value a thunk of that outcome throws: a located refusal and a look-alike at the located reason drawn, and the
 * collision variant, the one CompileError of the reason IdentifierCollision.
 */
export const thunkOutcomeOf = (
	outcome: ThunkOutcome,
	located: ProseTag
): { readonly kind: "returns" } | { readonly kind: "throws"; readonly value: unknown } => {
	switch (outcome) {
		case "returns":
			return { kind: "returns" }
		case "a refusal":
			return {
				kind: "throws",
				value: CompileError.make(prose(located, SourceLoc("planted", []), "a planted refusal"))
			}
		case "a collision":
			return {
				kind: "throws",
				value: CompileError.make({
					_tag: "IdentifierCollision",
					at: SourceLoc("planted", []),
					other: SourceLoc("planted too", []),
					identifier: "planted",
					what: "relation",
					declaration: "relation planted",
					otherDeclaration: "relation Planted"
				})
			}
		case "a look-alike":
			return {
				kind: "throws",
				value: Object.assign(new Error("a look-alike"), { reason: { _tag: located } })
			}
		case "an Error":
			return { kind: "throws", value: new Error("not a refusal") }
	}
}

/** Whether a block threw an AssertionError (anything else it threw fails the test). */
export const assertionFails = (block: () => unknown): boolean => {
	const outcome = Result.try(block)
	if (Result.isSuccess(outcome)) {
		return false
	}
	if (outcome.failure instanceof AssertionError) {
		return true
	}
	throw outcome.failure
}

/** An outcome drawn against a named one: a success one case in three, else a failure of the named one half the time. */
interface Planted<A> {
	readonly outcome: number
	readonly same: boolean
	readonly other: A
	readonly named: A
}

const plantedGen =
	<A>(options: Arr.NonEmptyReadonlyArray<A>): Gen<Planted<A>> =>
	(source) => ({
		outcome: source.draw(int(0, 2)),
		same: source.draw(boolean),
		other: source.draw(element(options)),
		named: source.draw(element(options))
	})

/** What the refused property requires: a success, a failure of the named reason, and one of another. */
export type PlantedFeature = "success" | "same reason" | "other reason"

export const plantedSituations = [
	"success",
	"same reason",
	"other reason"
] as const satisfies ReadonlyArray<PlantedFeature>

/** A planted failure, of the named reason or (`same` false) of the reason after it among the prose tags, never it. */
const failureOf =
	(same: boolean): Gen<Planted<ProseTag>> =>
	(source) => {
		const at = source.draw(int(0, proseTags.length - 1))
		const named = Arr.getUnsafe(proseTags, at)
		return {
			outcome: source.draw(int(1, 2)),
			same,
			other: Arr.getUnsafe(proseTags, (at + 1) % proseTags.length),
			named
		}
	}

/** A planted outcome reaching `feature` on every draw. */
const plantedAim = (feature: PlantedFeature): Gen<Planted<ProseTag>> => {
	switch (feature) {
		case "success":
			return (source) => ({ ...source.draw(plantedGen(proseTags)), outcome: 0 })
		case "same reason":
			return failureOf(true)
		case "other reason":
			return failureOf(false)
	}
}

/**
 * The refused property's space: every planted outcome over the prose tags, and a steered case whose turn aims at a
 * pending situation drawn at it (plantedAim), so the steered phase reaches every situation in at most as many cases as
 * there are.
 */
export const plantedSpace: Aimed<Planted<ProseTag>, PlantedFeature> = aimed(plantedGen(proseTags), {
	success: plantedAim("success"),
	"same reason": plantedAim("same reason"),
	"other reason": plantedAim("other reason")
})

/** A thunk's case: its outcome, whether it names the reason thrown, the located reason and another named reason. */
export interface ThunkCase {
	readonly outcome: ThunkOutcome
	readonly same: boolean
	readonly located: ProseTag
	readonly named: CompileReasonTag
}

/** What the throwsRefused property requires: each outcome holding where it can, and failing. */
export type ThunkFeature = `${ThunkOutcome} ${"holds" | "fails"}`

export const thunkSituations = [
	"returns fails",
	"a refusal holds",
	"a refusal fails",
	"a collision holds",
	"a collision fails",
	"a look-alike fails",
	"an Error fails"
] as const satisfies ReadonlyArray<ThunkFeature>

/** A thunk's case of `outcome`, naming the reason thrown where `same` and a reason other than it elsewhere. */
const thunkOf =
	(outcome: ThunkOutcome, same: boolean): Gen<ThunkCase> =>
	(source) => {
		const at = source.draw(int(0, proseTags.length - 1))
		const located = Arr.getUnsafe(proseTags, at)
		/** A reason that is neither the located one nor the collision: the prose tag after the located one. */
		const named: CompileReasonTag = Arr.getUnsafe(proseTags, (at + 1) % proseTags.length)
		return { outcome, same, located, named }
	}

/**
 * A thunk's case reaching `feature` on every draw: a refusal or a collision holds where it names the reason it throws,
 * and fails where it names another; returning, a look-alike and a plain Error fail whatever they name.
 */
const thunkAim = (feature: (typeof thunkSituations)[number]): Gen<ThunkCase> => {
	switch (feature) {
		case "returns fails":
			return thunkOf("returns", true)
		case "a refusal holds":
			return thunkOf("a refusal", true)
		case "a refusal fails":
			return thunkOf("a refusal", false)
		case "a collision holds":
			return thunkOf("a collision", true)
		case "a collision fails":
			return thunkOf("a collision", false)
		case "a look-alike fails":
			return thunkOf("a look-alike", true)
		case "an Error fails":
			return thunkOf("an Error", true)
	}
}

/**
 * The throwsRefused property's space: every thunk's case, and a steered case whose turn aims at a pending situation
 * drawn at it (thunkAim), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const thunkSpace: Aimed<ThunkCase, ThunkFeature> = aimed(
	(source) => ({
		outcome: source.draw(element(thunkOutcomes)),
		same: source.draw(boolean),
		located: source.draw(element(proseTags)),
		named: source.draw(element(namedTags))
	}),
	{
		"returns fails": thunkAim("returns fails"),
		"a refusal holds": thunkAim("a refusal holds"),
		"a refusal fails": thunkAim("a refusal fails"),
		"a collision holds": thunkAim("a collision holds"),
		"a collision fails": thunkAim("a collision fails"),
		"a look-alike fails": thunkAim("a look-alike fails"),
		"an Error fails": thunkAim("an Error fails")
	}
)
