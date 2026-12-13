/**
 * A stated merge's canonical zero keeps every key the checked DAG's analysis proved: a union whose arms each hold x0
 * equal to x1, one by copying a keyed float and one by a float literal or a parameter at both, is ordered by x0 alone, its key, where
 * the merge restates each arm's floats through the canonical zero (check/merge.ts canonicalMerges) and the order is
 * completed over the analysis of the DAG so restated (check/complete.ts completeStated).
 *
 * Oracle: the union's key, stated here: every arm holds x0 equal to x1 and the first copies K's key, so (x0) is a key
 * and the order the user stated, x0 ascending, is total as it is.
 *
 * Features: each literal, a zero of either sign, a number and each float a word names, and a parameter.
 *
 * And a union of H's rows twice whose arms each deliver their own float literal t, ordered by (k, t): through the
 * canonical zero each arm still fixes t to its literal, so t tells the arms apart and (k, t) is the union's key.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	completedOf,
	type Second,
	seconds,
	toldApartOf
} from "#test/unit/check/canonical-keys.fixtures.ts"

type Feature = "+0" | "-0" | "a number" | "NaN" | "Infinity" | "-Infinity" | "a parameter"

/** The literals the told-apart union's arms deliver: two numbers, a zero beside a number, or two floats a word names. */
type ToldFeature = "numbers" | "a zero" | "words"

const featureOf = (second: Second): Feature =>
	second.kind === "parameter" ? "a parameter" : literalFeature(second.value)

const literalFeature = (literal: number): Feature =>
	Number.isNaN(literal)
		? "NaN"
		: literal === Number.POSITIVE_INFINITY
			? "Infinity"
			: literal === Number.NEGATIVE_INFINITY
				? "-Infinity"
				: Object.is(literal, -0)
					? "-0"
					: literal === 0
						? "+0"
						: "a number"

/** A union arm's float literal or parameter keeps its key proof through the canonical zero, so the union is ordered by its key. */
export const aUnionArmsFloatLiteralOrParameterKeepsItsKeyProofThroughTheCanonicalZeroSoTheUnionIsOrderedByItsKeyAlone =
	property.exhaust(
		finite((source) => source.draw(element(seconds))),
		{
			needs: {},
			situations: [
				"+0",
				"-0",
				"a number",
				"NaN",
				"Infinity",
				"-Infinity",
				"a parameter"
			] satisfies ReadonlyArray<Reached<Feature>>,
			check: (_, c: Case<Feature>) => (second) =>
				Effect.sync(() => {
					c.note(featureOf(second))
					const completed = completedOf(second)
					assert.deepEqual(
						Arr.map(completed.order, (k): readonly [string, string] => [k.column, k.dir]),
						[["x0", "asc"]],
						"the union is ordered by x0 alone, its key"
					)
					assert.ok(
						completed.covered,
						"the analysis of the checked DAG proves a key of the ordered rows its order covers"
					)
				}),
			oracle: {
				kind: "specification",
				name: "the union's key (x0): every arm holds x0 equal to x1, the first copying K's key"
			},
			box: "a union of K's keyed float x at x0 and x1 and of one value at both per row of G, ordered by x0: a float literal, each zero, 1.5, NaN and each infinity, or the parameter p",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/logical/props.ts",
					original: '\t\t\tequal.push(statedEquality(first, o.name, { kind: "sameValue" }))\n',
					replacement: "",
					why: "A projection's outputs of one value are no class: the arm that delivers the parameter p at x0 and x1, each through its own canonical zero, holds them equal in no form, the union's key is its whole heading, and the order grows to (x0, x1)."
				}
			]
		}
	)

/** Two arms told apart by the float literal each delivers stay told apart through the canonical zero. */
export const aUnionsArmsToldApartByAFloatLiteralStayToldApartThroughTheCanonicalZero =
	property.exhaust(
		finite((source) =>
			source.draw(
				element<readonly [number, number]>([
					[1.5, 2.5],
					[0, -1],
					[Number.NaN, Number.POSITIVE_INFINITY]
				])
			)
		),
		{
			needs: {},
			situations: ["numbers", "a zero", "words"] satisfies ReadonlyArray<Reached<ToldFeature>>,
			check: (_, c: Case<ToldFeature>) => (literals) =>
				Effect.sync(() => {
					c.note(Number.isNaN(literals[0]) ? "words" : literals[0] === 0 ? "a zero" : "numbers")
					const completed = toldApartOf(literals)
					assert.deepEqual(
						Arr.map(completed.order, (k): readonly [string, string] => [k.column, k.dir]),
						[
							["k", "asc"],
							["t", "asc"]
						],
						"the union is ordered by (k, t), its key, the arms told apart by t"
					)
					assert.ok(
						completed.covered,
						"the analysis of the checked DAG proves a key of the ordered rows its order covers"
					)
				}),
			oracle: {
				kind: "specification",
				name: "the union's key (k, t): each arm keyed by H's k, the two told apart by the literal t"
			},
			box: "a union of H's rows twice, each arm delivering its own float literal t beside k and w, ordered by (k, t): two numbers, a zero and -1, NaN and Infinity",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/check/merge.ts",
					original: '\t\tif (expr.kind === "literal") {\n',
					replacement: '\t\tif (expr.kind === "literal" && expr.kind !== "literal") {\n',
					why: "A literal's canonical zero is canon(literal), a computed term: no arm fixes t to its literal any more, so nothing tells the arms apart, the union's key is its whole heading, and the order grows to (k, t, w)."
				}
			]
		}
	)
