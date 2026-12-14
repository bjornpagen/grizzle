/**
 * What the text analysis proves of a language's normal form, and the host's refusal of a computed text by it: a
 * language whose alphabet, its canonical automaton's or its members' structure's, lies below U+0300 is proved in NFC
 * (core/text.ts dfaNfc, alphabetNfc), so its stored column carries no NFC CHECK (ir/scalar.ts checksNfc); every
 * other language, the wildcard's among them, is checked, and the host refuses a text in no NFC it computes for a field
 * of it as textNotNfc at the field, before any statement is sent (runtime/write/fill.ts storedComputed), and stores one
 * in NFC as it is.
 *
 * The box, exhausted: each language of the table, analyzed as a str.regex descriptor's is (text/refinement.ts
 * textLookup), stated proved or not by hand from its members, with a computed text in no NFC (e and U+0301) and one in
 * NFC (U+00E9) for a field of it.
 *
 * Oracle: specification, UAX #15: no code point below U+0300 leaves a text in no NFC.
 *
 * Features: each language's proof, and each computed text refused or stored.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, String as Str } from "effect"
import {
	capabilitiesOf,
	checksNfc,
	type ScalarType,
	textInfoOf,
	unboundedBytes
} from "#compiler/ir/scalar.ts"
import { storedComputed } from "#compiler/runtime/write/fill.ts"
import { textLookup } from "#compiler/text/refinement.ts"
import { succeeded } from "#test/support/assert.ts"

/** A language of the box: its pattern, under u or su, and whether every member is in NFC as its analysis proves it. */
interface Language {
	readonly source: string
	readonly flags: "u" | "su"
	readonly proved: boolean
	readonly why: string
}

const languages: Arr.NonEmptyReadonlyArray<Language> = [
	{ source: "^[a-z0-9_]{1,16}$", flags: "u", proved: true, why: "an ASCII alphabet" },
	{ source: "^[a-z\\u{E0}-\\u{FF}]*$", flags: "u", proved: true, why: "an alphabet below U+0300" },
	{ source: "^.*$", flags: "su", proved: false, why: "every text" },
	{ source: "^[a-z]+\\u{301}$", flags: "u", proved: false, why: "a combining mark after a letter" },
	{
		source: "^(\\u{1E69}lpha|\\u{1D5}mega)$",
		flags: "u",
		proved: false,
		why: "an alphabet past U+0300, though each member is in NFC"
	},
	{
		source: "^(?:a|b\\u{301}?)c$",
		flags: "u",
		proved: false,
		why: "an optional combining mark the automaton keeps"
	},
	{
		source: "^(e\\u{301}lpha|xmega)$",
		flags: "u",
		proved: false,
		why: "a finite language holding a decomposed member"
	},
	{ source: "^\\u{1100}\\u{1161}$", flags: "u", proved: false, why: "conjoining jamo NFC composes" }
]

/** A case: a language and a computed text for a field of it. */
interface NfcCase {
	readonly language: Language
	readonly text: string
}

const caseGen: Gen<NfcCase> = (source) => ({
	language: source.draw(element(languages)),
	text: source.draw(element(["é", "é"]))
})

type Feature =
	| "a language proved in NFC"
	| "a language checked"
	| "a computed text refused"
	| "a computed text stored"

/** The text type a field of `language` is of, as a str.regex descriptor's analysis types it. */
const typeOf = (language: Language): ScalarType => {
	const patterns = [{ source: language.source, flags: language.flags }] as const
	const analyzed = succeeded(
		textLookup(patterns, unboundedBytes),
		`the analysis of /${language.source}/`
	)
	return {
		carrier: "text",
		caps: capabilitiesOf("text"),
		domain: undefined,
		text: textInfoOf(patterns, analyzed)
	}
}

/** A language is proved in NFC exactly where its alphabet lies below U+0300, and the host refuses a computed text in no NFC for a field of every other. */
export const aLanguageIsProvedInNfcExactlyWhereItsAlphabetLiesBelowU0300AndTheHostRefusesAComputedTextInNoNfcForAFieldOfEveryOther =
	property.exhaust(finite(caseGen), {
		box: "each language of the table, with a computed text in no NFC and one in NFC for a field of it",
		needs: {},
		situations: [
			"a language proved in NFC",
			"a language checked",
			"a computed text refused",
			"a computed text stored"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (k: NfcCase) =>
			Effect.sync(() => {
				const type = typeOf(k.language)
				assert.equal(
					checksNfc(type),
					!k.language.proved,
					`/${k.language.source}/, ${k.language.why}: ${k.language.proved ? "proved in NFC" : "checked"}`
				)
				c.note(k.language.proved ? "a language proved in NFC" : "a language checked")
				const stored = storedComputed({ relation: "R", field: "f" }, type, k.text)
				const refused = !k.language.proved && k.text !== Str.normalize("NFC")(k.text)
				assert.equal(
					!stored.ok,
					refused,
					`${Formatter.format(k.text)} for a field of /${k.language.source}/`
				)
				c.note(refused ? "a computed text refused" : "a computed text stored")
			}),
		oracle: {
			kind: "specification",
			name: "UAX #15: no code point below U+0300 leaves a text in no NFC"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/text.ts",
				original:
					"\tdfa.states.every((state) => state.edges.every((edge) => within(edge.set, nfcAlphabet)))",
				replacement:
					"\tdfa.states.every((state) => state.edges.every((edge) => edge.set.length > 0))",
				why: "Every language within the automaton's bounds is proved in NFC, so a column of a combining mark after a letter carries no CHECK."
			},
			{
				file: "packages/engine/src/runtime/write/fill.ts",
				original: '\treturn checksNfc(type) && typeof held === "string" && !isNfc(held)',
				replacement: '\treturn false && typeof held === "string" && !isNfc(held)',
				why: "The host stores a computed text in no NFC for a checked field, which only its column's CHECK refuses, after the write is sent."
			}
		]
	})
