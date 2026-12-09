/**
 * Reading an XML Schema pattern builds a bounded number of sets for each thing it writes (packages/text/src/regex/xsd.ts
 * with charset.ts): a character class's members are kept raw and made one set where the class closes, its escapes'
 * sets are joined to it by merging, a set already within XML's characters is its own part of them, and every class
 * escape (`\d`, `\w`, `\i`, `\s` and their complements) and category is a constant of the grammar, built once with the
 * module. So a pattern builds a set for each class, character and alternative it writes, a few more for a negative
 * class or a subtraction, and none for an escape, however often the pattern writes it. Before, a class built a set for each member, one for their
 * union and four for its part within XML's characters, and each `\w` rebuilt three categories, their union and its
 * complement: a 4,388-character pattern of 92 alternatives took 103 ms to read, and a short pattern of `\w`s 88 ms.
 *
 * The count is work, never time: V8's precise coverage counts each call of charset.ts's one constructor of a set,
 * freezeSet, while xsdPattern reads the drawn pattern (kernel/calls.ts callCounts). The pattern is drawn from atoms of
 * every kind, joined into alternatives, and read twice over, once as drawn and once with each escape written ten times in a row.
 *
 * Features: a positive class, a negative class, a class with an escape, a class subtraction, a character, an escape, a
 * wildcard, several alternatives.
 */

import { xsdPattern } from "@bjornpagen/grizzle-text/regex/xsd"
import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import type { Reached } from "@bjornpagen/testing/features"
import { array, element, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { callCounts } from "#test/support/kernel/calls.ts"

type ConstructionFeature =
	| "a positive class"
	| "a negative class"
	| "a class with an escape"
	| "a class subtraction"
	| "a character"
	| "an escape"
	| "a wildcard"
	| "several alternatives"

/** One atom of a pattern, as written, with its feature and the sets reading it may build. */
interface Atom {
	readonly text: string
	readonly feature: ConstructionFeature
	readonly sets: number
}

const atoms: ReadonlyArray<Atom> & Readonly<{ 0: Atom }> = [
	{ text: "[cC]", feature: "a positive class", sets: 1 },
	{ text: "[a-fK9]", feature: "a positive class", sets: 1 },
	{ text: "[^ab]", feature: "a negative class", sets: 3 },
	{ text: "[\\w\\-]", feature: "a class with an escape", sets: 2 },
	{ text: "[\\d\\s.]", feature: "a class with an escape", sets: 3 },
	{ text: "[a-z-[aeiou]]", feature: "a class subtraction", sets: 4 },
	{ text: "x", feature: "a character", sets: 1 },
	{ text: "\\.", feature: "a character", sets: 1 },
	{ text: "\\w", feature: "an escape", sets: 0 },
	{ text: "\\D", feature: "an escape", sets: 0 },
	{ text: "\\p{Lu}", feature: "an escape", sets: 0 },
	{ text: ".", feature: "a wildcard", sets: 0 }
]

interface ConstructionCase {
	readonly arms: ReadonlyArray<ReadonlyArray<Atom>>
}

const constructionCaseGen: Gen<ConstructionCase> = (source) => ({
	arms: source.draw(array(array(element(atoms), { min: 1, max: 6 }), { min: 1, max: 5 }))
})

/** freezeSet: the one constructor of a set, which every set charset.ts gives passes through. */
const sites = Object.freeze({
	sets: { file: "packages/text/src/regex/charset.ts", name: "freezeSet" }
})

/**
 * The sets the reading may build: its atoms' (one for a class's members, one for each escape set merged into them, two
 * more for a negative group's complement within XML's characters, two for a subtraction, one for a character, none for
 * an escape or the wildcard), and one for each alternative past the first, whose sets the alternation merges.
 */
const budgetOf = (arms: ReadonlyArray<ReadonlyArray<Atom>>): number =>
	Arr.reduce(Arr.flatten(arms), 0, (n, atom) => n + atom.sets) + arms.length - 1

/** Reading a pattern builds a set for each class, character and alternative it writes, and none for an escape. */
export const readingAnXmlSchemaPatternBuildsASetForEachClassCharacterAndAlternativeItWritesAndNoneForAnEscape =
	property.explore(constructionCaseGen, {
		needs: { calls: callCounting },
		situations: [
			"a positive class",
			"a negative class",
			"a class with an escape",
			"a class subtraction",
			"a character",
			"an escape",
			"a wildcard",
			"several alternatives"
		] satisfies ReadonlyArray<Reached<ConstructionFeature>>,
		kept: [],
		check: (_, c: Case<ConstructionFeature>) => (k) =>
			Effect.gen(function* () {
				const pattern = Arr.join(
					Arr.map(k.arms, (arm) =>
						Arr.join(
							Arr.map(arm, (atom) => atom.text),
							""
						)
					),
					"|"
				)
				const [read, counts] = yield* callCounts(
					Effect.sync(() => xsdPattern(pattern)),
					sites
				)
				assert.ok(read.ok, `${pattern} is an XML Schema pattern`)
				const budget = budgetOf(k.arms)
				assert.ok(
					counts.sets <= budget,
					`${pattern}: reading it built ${counts.sets} sets, past its budget of ${budget}`
				)
				const repeated = Arr.join(
					Arr.map(k.arms, (arm) =>
						Arr.join(
							Arr.map(arm, (atom) =>
								atom.feature === "an escape" ? Str.repeat(10)(atom.text) : atom.text
							),
							""
						)
					),
					"|"
				)
				const [again, repeatedCounts] = yield* callCounts(
					Effect.sync(() => xsdPattern(repeated)),
					sites
				)
				assert.ok(again.ok, `${repeated} is an XML Schema pattern`)
				assert.ok(
					repeatedCounts.sets <= counts.sets,
					`${repeated}: an escape written ten times builds no more sets than it does written once (${repeatedCounts.sets}, against ${counts.sets})`
				)
				for (const atom of Arr.flatten(k.arms)) {
					c.note(atom.feature)
				}
				if (k.arms.length > 1) {
					c.note("several alternatives")
				}
			}),
		oracle: {
			kind: "specification",
			name: "the sets charset.ts constructs while xsdPattern reads the pattern, counted by V8's precise coverage, within the budget its atoms state"
		},
		budget: { floor: 50, steered: 0 },
		kills: [
			{
				file: "packages/text/src/regex/charset.ts",
				original: "\tif (within(b, a)) {\n\t\treturn b\n\t}",
				replacement: "\tif (false) {\n\t\treturn b\n\t}",
				why: "a class or character already within XML's characters builds its part of them again: each one builds a set more than its budget."
			},
			{
				file: "packages/text/src/regex/xsd.ts",
				original: '\t\t\treturn { kind: "class", set: multi }',
				replacement: '\t\t\treturn { kind: "class", set: union([multi, multi]) }',
				why: "an escape builds its set where the pattern writes it: an escape written ten times builds ten sets, and one written once builds one past its budget of none."
			},
			{
				file: "packages/text/src/regex/xsd.ts",
				original: "\t\tconst members = union([charSet(group.members), ...group.escapes])",
				replacement:
					"\t\tconst members = union([...group.members.map((m) => charSet([m])), ...group.escapes])",
				why: "a class builds a set for each member before their union, as it did when a class of two characters built seven: a class of several members passes its budget of one."
			}
		]
	})
