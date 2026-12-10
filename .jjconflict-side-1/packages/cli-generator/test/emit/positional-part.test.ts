/**
 * A multipart part nested by position (design 6.3, HT:B16) is sent by its `api/` builder from its position rules
 * alone, which name no flag: the author config renaming the part's flag leaves every `api/` module byte for byte as it
 * was, and only the `cli/` module, which spells flags, names it, in the form assertion that refuses a file past the
 * positions (a part with an item rule takes any number and is bounded by none).
 *
 * Oracle: the twin generated with the other flag spelling, and design 4.4's split that cli/ owns every flag spelling.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Option, String as Str } from "effect"
import {
	commandModule,
	flagOf,
	generatedOf,
	type PositionalFeature,
	positionalFeatures,
	positionalSpace
} from "#test/emit/positional-part.fixtures.ts"

/** Renaming a positional part's flag changes no api module, and the cli module bounds its files under that flag. */
export const positionalPart = property.exhaust(positionalSpace, {
	box: "a 3.2 part nested by position, one position with or without an item rule, its flag renamed or not",
	needs: {},
	situations: [
		"flag renamed",
		"flag its own",
		"positions bounded",
		"item rule"
	] satisfies ReadonlyArray<Reached<PositionalFeature>>,
	check: (_, k: Case<PositionalFeature>) => (c) =>
		Effect.gen(function* () {
			k.noteAll(positionalFeatures(c))
			const generated = yield* generatedOf(c)
			const twin = yield* generatedOf({ ...c, renamed: !c.renamed })
			assert.deepEqual(generated.api, twin.api, "the flag's spelling changes no api module")
			const module = Option.getOrElse(commandModule(generated), () => "")
			assert.equal(
				Str.includes("positional")(module),
				!c.item,
				"only a part with no item rule is bounded by the form assertion"
			)
			assert.ok(Str.includes(`"${flagOf(c)}"`)(module), "the cli module spells the part's flag")
		}),
	oracle: {
		kind: "specification",
		name: "the twin with the other flag spelling, and cli/ spelling every flag (design 4.4)"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli-generator/src/emit/cli.ts",
			original:
				'\t\t\t...(positional.length === 0 ? [] : ([["positional", obj(positional)]] as const)),\n',
			replacement: "",
			why: "The form assertion holds no positional bounds, so a file past a part's positions is not refused with its flag; the property fails (neon-r2 cg-emit#1)."
		}
	]
})
