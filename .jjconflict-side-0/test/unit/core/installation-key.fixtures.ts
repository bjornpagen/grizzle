/** What the properties of installation-key.test.ts read: their spaces, the specification and the cases. */

import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int, string } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Effect, Formatter, String as Str } from "effect"
import {
	conversionOf,
	identifierOf,
	identity,
	installedSchema,
	internalsSchema,
	maxIdentifierBytes,
	parseInstallationKey,
	parseSchemaName
} from "#compiler/core/identity.ts"
import { SourceLoc } from "#compiler/core/loc.ts"

/** The key's shape by the specification: a lowercase letter, then lowercase letters and digits, no `_`. */
const keyShape = regex("^[a-z][a-z0-9]*$")

/** The most bytes a key takes by the specification: `__grizzle_<key>` fits PostgreSQL's 63. */
const keyBudget = 63 - "__grizzle_".length

/** Whether `text` is an installation key by the specification. */
const specified = (text: string): boolean =>
	keyShape.test(text) && text !== "pg" && text !== "grizzle" && utf8Length(text) <= keyBudget

export type KeyFeature =
	| "a key"
	| "an underscore"
	| "an uppercase letter"
	| "a leading digit"
	| "empty"
	| "pg"
	| "grizzle"
	| "a key at the budget"
	| "one byte past the budget"

/** A drawn text: a run of key characters and others, a reserved word, or a run of `k` at or one past the budget. */
export const keyTextGen: Gen<string> = (source) => {
	switch (source.draw(int(0, 5))) {
		case 0:
			return source.draw(element(["pg", "grizzle", ""]))
		case 1:
			return Str.repeat(keyBudget + source.draw(int(0, 1)))("k")
		default:
			return source.draw(
				string(element(["a", "q", "z", "0", "7", "_", "Q", "-", "pg"]), { min: 1, max: 12 })
			)
	}
}

const keyNotes = (text: string): ReadonlyArray<KeyFeature> => {
	if (text === "") {
		return ["empty"]
	}
	if (text === "pg" || text === "grizzle") {
		return [text]
	}
	const notes: Array<KeyFeature> = []
	if (Str.includes("_")(text)) {
		notes.push("an underscore")
	}
	if (regex("[A-Z]").test(text)) {
		notes.push("an uppercase letter")
	}
	if (regex("^[0-9]").test(text)) {
		notes.push("a leading digit")
	}
	if (utf8Length(text) === keyBudget && keyShape.test(text)) {
		notes.push("a key at the budget")
	}
	if (utf8Length(text) === keyBudget + 1 && keyShape.test(text)) {
		notes.push("one byte past the budget")
	}
	if (specified(text)) {
		notes.push("a key")
	}
	return notes
}

/** A drawn text parses as a key exactly when the specification admits it, and then as itself, never converted. */
export const keyCase = (text: string, c: Case<KeyFeature>) =>
	Effect.sync(() => {
		c.noteAll(keyNotes(text))
		const parsed = parseInstallationKey(text)
		assert.equal(
			parsed.ok,
			specified(text),
			`${Formatter.format(text)} parses exactly when it is a key`
		)
		if (parsed.ok) {
			const key: string = parsed.value
			assert.equal(key, text, "a key parses to itself")
			assert.equal(internalsSchema(parsed.value), `__grizzle_${text}`, "its internals schema")
			assert.ok(
				utf8Length(internalsSchema(parsed.value)) <= maxIdentifierBytes,
				"its internals fit"
			)
		}
	})

/** Two installations' levels: each a key and a level's declared name. */
interface Pair {
	readonly a: { readonly key: string; readonly level: string }
	readonly b: { readonly key: string; readonly level: string }
}

export type PairFeature = "one key" | "two keys" | "one level name" | "a key that leads the other"

const keyGen: Gen<string> = (source) =>
	`${source.draw(element(["a", "ab", "q", "qti"]))}${source.draw(string(element(["", "b", "c", "1"]), { min: 0, max: 2 }))}`

/** A level's declared name, words whose conversion may begin with a key's letters. */
const levelGen: Gen<string> = (source) =>
	source.draw(element(["Qti", "B", "BC", "CTraits", "AbC", "Q1", "Rubrics", "TimebackLists"]))

export const pairGen: Gen<Pair> = (source) => ({
	a: { key: source.draw(keyGen), level: source.draw(levelGen) },
	b: { key: source.draw(keyGen), level: source.draw(levelGen) }
})

/**
 * Each level's client schema is its key, `_` and its conversion, its key the text before its first `_`, so two
 * installations' (key, level) pairs that differ render two schemas, and no client schema is an internals schema.
 */
export const pairCase = (pair: Pair, c: Case<PairFeature>) =>
	Effect.sync(() => {
		const render = (side: Pair["a"]) => {
			const key = parseInstallationKey(side.key)
			const level = parseSchemaName(side.level)
			assert.ok(key.ok && level.ok, `${side.key} and ${side.level} are admitted`)
			const minted = installedSchema(key.value, level.value, SourceLoc("test", []))
			assert.equal(identifierOf(minted), identifierOf(identity.schema(key.value, level.value)))
			const text: string = identifierOf(minted)
			return text
		}
		const a = render(pair.a)
		const b = render(pair.b)
		c.note(pair.a.key === pair.b.key ? "one key" : "two keys")
		if (pair.a.level === pair.b.level) {
			c.note("one level name")
		}
		if (
			pair.a.key !== pair.b.key &&
			(Str.startsWith(pair.a.key)(pair.b.key) || Str.startsWith(pair.b.key)(pair.a.key))
		) {
			c.note("a key that leads the other")
		}
		for (const [side, rendered] of [
			[pair.a, a],
			[pair.b, b]
		] as const) {
			assert.equal(
				rendered,
				`${side.key}_${conversionOf(side.level)}`,
				"the key, _ and the conversion"
			)
			assert.equal(Str.split("_")(rendered)[0], side.key, "the key leads up to the first _")
			assert.ok(!Str.startsWith("__grizzle_")(rendered), "no client schema is an internals schema")
		}
		const same =
			pair.a.key === pair.b.key && conversionOf(pair.a.level) === conversionOf(pair.b.level)
		assert.equal(
			a === b,
			same,
			"two (key, level) pairs render one schema exactly when they are one pair"
		)
	})
