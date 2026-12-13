/** What the properties of role-prefix.test.ts read: its spaces, models and helpers. */

import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { assert } from "@bjornpagen/testing/assert"
import { array, boolean, codePoint, element, type Gen, int, string } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, Formatter, Option, Result, String as Str } from "effect"
import { rolePrefixOf } from "#adapter/served/served.ts"
import {
	conversionOf,
	internalsPrefix,
	maxIdentifierBytes,
	parseRolePrefix,
	parseSchemaName,
	roleInSpace
} from "#compiler/core/identity.ts"

/**
 * Words of lowercase letters and digits joined by single underscores, led by a letter: the shape of a prefix, so no
 * `_` is doubled or last.
 */
const joinedWords = regex("^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$")

/**
 * The most bytes a role prefix takes by the specification: the longest hashed role name the naming door mints,
 * `__aside_` and a ten-character digest, fits after it and `__` in PostgreSQL's 63.
 */
const prefixBudget = 63 - "__".length - "__aside_".length - 10

/** Whether `text` is a role prefix by the specification. */
const specified = (text: string): boolean =>
	joinedWords.test(text) &&
	text !== "pg" &&
	!Str.startsWith("pg_")(text) &&
	utf8Length(text) <= prefixBudget

interface Valid {
	readonly prefix: string
	readonly stem: string
}

export type ValidFeature = "a digit inside a word" | "several words"

const wordGen: Gen<string> = string(codePoint(0x61, 0x7a), { min: 1, max: 5 })

/** A word, then a letter, then perhaps digits: a segment that starts with a letter and never spells `pg` alone. */
const segmentGen: Gen<string> = (source) =>
	`${source.draw(wordGen)}x${source.draw(string(codePoint(0x30, 0x39), { min: 0, max: 3 }))}`

export const validGen: Gen<Valid> = (source) => {
	const segments = [
		source.draw(segmentGen),
		...source.draw(
			array(string(element(["a", "b", "z", "0", "8", "9"]), { min: 1, max: 4 }), { min: 0, max: 2 })
		)
	]
	const stem = `${source.draw(wordGen)}__${source.draw(wordGen)}`
	return { prefix: Arr.join(segments, "_"), stem }
}

const validNotes = (v: Valid): ReadonlyArray<ValidFeature> => [
	...(regex("[a-z][0-9]|[0-9][a-z]").test(v.prefix) ? (["a digit inside a word"] as const) : []),
	...(Str.includes("_")(v.prefix) ? (["several words"] as const) : [])
]

export const validCase = (v: Valid, c: Case<ValidFeature>) =>
	Effect.sync(() => {
		c.noteAll(validNotes(v))
		const parsed = parseRolePrefix(v.prefix)
		assert.ok(parsed.ok, `${v.prefix} is a prefix`)
		const verbatim: string = parsed.value
		assert.equal(verbatim, v.prefix, "the prefix parses to itself, never converted")
		const installed = roleInSpace({ kind: "prefixed", prefix: parsed.value }, v.stem)
		const expected = `${v.prefix}__${v.stem}`
		if (utf8Length(expected) > maxIdentifierBytes) {
			assert.ok(!installed.ok, `${expected} is past the identifier`)
			return
		}
		assert.ok(installed.ok, `${expected} fits the identifier`)
		assert.equal<string>(
			installed.value,
			expected,
			"the installed role is the prefix, __ and the stem"
		)
	})

export type RefusedFeature =
	| "a prefix"
	| "a character"
	| "a leading digit"
	| "a leading underscore"
	| "a double underscore"
	| "a trailing underscore"
	| "pg_ first"
	| "pg alone"
	| "empty"
	| "too long"
	| "a prefix at the budget"
	| "a prefix one byte past the budget"

/**
 * A text a connection might give as a prefix: drawn characters, perhaps led by `pg_`, perhaps past 63 bytes; `pg`
 * itself; a word led by `_`, which only its lead refuses; a word ended by `_`, which only its end refuses; or a run of
 * `q` at the budget or one byte past it, which a draw of characters all but never spells.
 */
export const textGen: Gen<string> = (source) => {
	const shape = source.draw(int(0, 6))
	if (shape === 6) {
		return `${source.draw(wordGen)}_`
	}
	if (shape === 0) {
		return Str.repeat(prefixBudget + source.draw(int(0, 1)))("q")
	}
	if (shape === 1) {
		return "pg"
	}
	if (shape === 2) {
		return `_${source.draw(wordGen)}`
	}
	const body = source.draw(
		string(element(["a", "q", "z", "B", "Q", "0", "9", "_", "-", " "]), {
			min: 0,
			max: source.draw(boolean) ? 70 : 8
		})
	)
	return source.draw(int(0, 3)) === 0 ? `pg_${body}` : body
}

const refusedNotes = (text: string): ReadonlyArray<RefusedFeature> => {
	const atBudget = regex("^q+$").test(text) && utf8Length(text) === prefixBudget
	const pastBudget = regex("^q+$").test(text) && utf8Length(text) === prefixBudget + 1
	if (specified(text)) {
		return ["a prefix", ...(atBudget ? (["a prefix at the budget"] as const) : [])]
	}
	if (pastBudget) {
		return ["too long", "a prefix one byte past the budget"]
	}
	return [
		...(text === "" ? (["empty"] as const) : []),
		...(regex("[^a-z0-9_]").test(text) ? (["a character"] as const) : []),
		...(regex("^[0-9]").test(text) ? (["a leading digit"] as const) : []),
		...(Str.startsWith("_")(text) ? (["a leading underscore"] as const) : []),
		...(Str.includes("__")(text) ? (["a double underscore"] as const) : []),
		...(Str.endsWith("_")(text) ? (["a trailing underscore"] as const) : []),
		...(Str.startsWith("pg_")(text) ? (["pg_ first"] as const) : []),
		...(text === "pg" ? (["pg alone"] as const) : []),
		...(utf8Length(text) > prefixBudget ? (["too long"] as const) : [])
	]
}

export const refusedCase = (text: string, c: Case<RefusedFeature>) =>
	Effect.sync(() => {
		c.noteAll(refusedNotes(text))
		const parsed = parseRolePrefix(text)
		assert.equal(
			parsed.ok,
			specified(text),
			`${Formatter.format(text)} parses exactly when it is a prefix`
		)
		if (parsed.ok) {
			const verbatim: string = parsed.value
			assert.equal(verbatim, text, "a prefix parses to itself")
		}
		assert.deepEqual(
			rolePrefixOf(text),
			parsed.ok ? Result.succeed(parsed.value) : Result.fail(parsed.error),
			"the runtime entry's rolePrefixOf states the one rule"
		)
	})

/**
 * Two texts a connection might give as prefixes, drawn about one word so they collide where a rule could let them: the
 * word, the word with a `_`, a digit or another word after it, or a `_` and a word, or the word ended by `_` or `__`;
 * and a stem, two words joined by `__`, as every stem is.
 */
export const pairGen: Gen<Pairing> = (source) => {
	const word = source.draw(wordGen)
	const next = (): string =>
		`${word}${source.draw(element(["", "_", "__", "_7", "7", "_a", "a"]))}${source.draw(boolean) ? `_${source.draw(wordGen)}` : ""}`
	return { first: next(), second: next(), stem: `${source.draw(wordGen)}__${source.draw(wordGen)}` }
}

interface Pairing {
	readonly first: string
	readonly second: string
	readonly stem: string
}

export type PairingFeature =
	| "two prefixes"
	| "one prefix"
	| "a prefix and its extension"
	| "a refused text"

/** The prefix a role name reads as: its text before its first `__`. */
const leadOf = (role: string): string =>
	Option.match(Str.indexOf("__")(role), {
		onNone: () => role,
		onSome: (at) => Str.slice(0, at)(role)
	})

/**
 * Every prefix parseRolePrefix admits leads each role it installs (roleInSpace) as itself, the role's text before its
 * first `__`, so no other prefix, admitted beside it, leads that role: two installations' roles part at their leads.
 */
export const pairingCase = (p: Pairing, c: Case<PairingFeature>) =>
	Effect.sync(() => {
		const admitted = Arr.filterMap([p.first, p.second], (text) => {
			const parsed = parseRolePrefix(text)
			return parsed.ok ? Result.succeed(parsed.value) : Result.failVoid
		})
		c.note(
			admitted.length === 2
				? p.first === p.second
					? "one prefix"
					: Str.startsWith(p.first)(p.second) || Str.startsWith(p.second)(p.first)
						? "a prefix and its extension"
						: "two prefixes"
				: "a refused text"
		)
		for (const prefix of admitted) {
			const role = roleInSpace({ kind: "prefixed", prefix }, p.stem)
			if (!role.ok) {
				continue
			}
			const own: string = prefix
			assert.equal(
				leadOf(role.value),
				own,
				`${role.value} leads with its own prefix ${own}, so it reads as no other prefix's role`
			)
		}
	})

/** A drawn schema name led by `pg` in some case, then nothing, `_` and a word, a capitalized word or a lowercase word. */
export const schemaNameGen: Gen<string> = (source) => {
	const lead = source.draw(element(["pg", "Pg", "PG", "pG"]))
	const word = source.draw(wordGen)
	switch (source.draw(int(0, 3))) {
		case 0:
			return lead
		case 1:
			return `${lead}_${word}`
		case 2:
			return `${lead}${Str.capitalize(word)}`
		default:
			return `${lead}${word}`
	}
}

export type SchemaNameFeature = "pg alone" | "led by pg_" | "led by pg and more" | "led by p_g"

/**
 * A schema name is refused as reserved exactly when its conversion, the lead of its roles' `<schema>__<name>`, is `pg`
 * or starts with `pg_`: either way every role it leads starts with `pg_`, which PostgreSQL reserves (42939).
 */
export const schemaNameCase = (name: string, c: Case<SchemaNameFeature>) =>
	Effect.sync(() => {
		const conversion = conversionOf(name)
		const reserved = conversion === "pg" || Str.startsWith("pg_")(conversion)
		c.note(
			conversion === "pg"
				? "pg alone"
				: Str.startsWith("pg_")(conversion)
					? "led by pg_"
					: Str.startsWith("p_g")(conversion)
						? "led by p_g"
						: "led by pg and more"
		)
		const parsed = parseSchemaName(name)
		assert.equal(
			parsed.ok,
			!reserved,
			`${name} (conversion ${conversion}) is refused exactly when reserved`
		)
		if (!parsed.ok) {
			assert.equal(parsed.error.kind, "reserved", `${name} is refused as reserved`)
		}
	})

/**
 * A schema's declared name about the internals schema's lead and the bound it leaves: `grizzle` itself, led by
 * `grizzle_` in any case, led by `grizzle` and more (`grizzlers`, which is no internals schema), led by `grizz_le`, or a
 * run of `q` of 51 to 56 bytes, about schemaNameMaxBytes (53), each spelled as a declared name is.
 */
export const internalsNameGen: Gen<string> = (source) => {
	const lead = source.draw(element(["grizzle", "Grizzle", "GRIZZLE"]))
	const word = source.draw(wordGen)
	switch (source.draw(int(0, 4))) {
		case 0:
			return lead
		case 1:
			return `${lead}_${word}`
		case 2:
			return `${lead}${Str.capitalize(word)}`
		case 3:
			return `${lead}${word}`
		default:
			return Str.repeat(source.draw(int(51, 56)))("q")
	}
}

export type InternalsNameFeature =
	| "grizzle alone"
	| "led by grizzle_"
	| "led by grizzle and more"
	| "at the bound"
	| "past the bound"

/**
 * The internals schema of the installation a schema roots is internalsPrefix, `__grizzle_`, and its conversion, so a
 * schema's name is refused as grizzle's exactly when its conversion is `grizzle` or starts with `grizzle_`, and as too
 * long exactly when its conversion takes more than 63 - 10 = 53 bytes: the prefix and it would pass PostgreSQL's 63.
 * Every other name of this draw is admitted.
 */
export const internalsNameCase = (name: string, c: Case<InternalsNameFeature>) =>
	Effect.sync(() => {
		const conversion = conversionOf(name)
		const internals = conversion === "grizzle" || Str.startsWith("grizzle_")(conversion)
		const bytes = utf8Length(conversion)
		const tooLong = !internals && bytes > 63 - internalsPrefix.length
		c.note(
			conversion === "grizzle"
				? "grizzle alone"
				: Str.startsWith("grizzle_")(conversion)
					? "led by grizzle_"
					: Str.startsWith("grizzle")(conversion)
						? "led by grizzle and more"
						: tooLong
							? "past the bound"
							: "at the bound"
		)
		const parsed = parseSchemaName(name)
		assert.equal(
			parsed.ok,
			!internals && !tooLong,
			`${name} (conversion ${conversion}, ${bytes} bytes) is refused exactly when it is an internals schema's or too long`
		)
		if (!parsed.ok) {
			assert.equal(
				parsed.error.kind,
				internals ? "internals" : "internalsTooLong",
				`${name} is refused as ${internals ? "the internals schema's" : "too long for its internals schema"}`
			)
		}
	})
