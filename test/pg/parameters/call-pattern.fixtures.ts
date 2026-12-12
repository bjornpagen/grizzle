/** What the property of call-pattern.test.ts reads: its schema, its reads, its space and its model. */

import type { MatchFlags } from "@bjornpagen/grizzle-text/regex/parse"
import { codePointsText } from "@bjornpagen/grizzle-text/text"
import { array, element, type Gen, map, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr, String as Str } from "effect"
import { admitIr } from "#compiler/ir/pattern.ts"
import { Text } from "#compiler/public/compute.ts"
import { query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { Id } from "#test/support/ids.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"
import { jsMatcher } from "#test/support/regex.ts"
import { patternOver } from "#test/support/unit/text/generators.ts"

/** A document's title: a text within 64 bytes, so a match's subject is proved within PostgreSQL's regex bound. */
const Title = str.bytes(64)

const Doc = relation("Doc", { id: Id, title: Title }, ["id"])

export const Docs = schema("Docs", [Doc], [])

/** The documents whose title holds a match of the call's pattern `q`, under `flags`. */
const matchedUnder = <const F extends MatchFlags>(flags: F) =>
	query(Docs).rule((r) => {
		const { id, title } = v(Doc, "doc")
		return r
			.match(Doc, { id, title })
			.where(Text.matches(title, Text.patternParam("q", flags)))
			.find({ id })
	})

const matchedIsu = matchedUnder("isu")

/** The documents matchedIsu delivers, read through an import of it that passes the importer's `q` through. */
const boundOnce = query(Docs).rule((r) => {
	const inner = matchedIsu.bind({ q: Text.patternParam("q", "isu") })
	const { id } = v(inner, "once")
	return r.match(inner, { id }).find({ id })
})

/** boundOnce's documents through a second import that passes `q` through. */
const boundTwice = query(Docs).rule((r) => {
	const inner = boundOnce.bind({ q: Text.patternParam("q", "isu") })
	const { id } = v(inner, "twice")
	return r.match(inner, { id }).find({ id })
})

/** boundTwice's documents through a third import that passes `q` through: three binds deep, as TimeBack's members. */
const boundThrice = query(Docs).rule((r) => {
	const inner = boundTwice.bind({ q: Text.patternParam("q", "isu") })
	const { id } = v(inner, "thrice")
	return r.match(inner, { id }).find({ id })
})

/** The reads a case calls, one per flags, and the read under isu again through three binds that pass its pattern through. */
const readsByFlags = {
	u: matchedUnder("u"),
	su: matchedUnder("su"),
	iu: matchedUnder("iu"),
	isu: matchedIsu,
	isuBound: boundThrice
} as const

/**
 * The alphabet of titles and patterns: cased letters whose folding classes hold more than their lower and upper case
 * (k, K and the Kelvin sign; s, S and the long s; the three sigmas; a titlecase digraph), the dotted and dotless i
 * beside i and I, a newline, which dot under u refuses, and characters no case maps.
 */
const alphabet = [
	0x6b, 0x4b, 0x212a, 0x73, 0x53, 0x17f, 0x3c3, 0x3c2, 0x3a3, 0x1c5, 0x1c6, 0x69, 0x49, 0x130,
	0x131, 0x0a, 0x30, 0x2d
] as const

/**
 * Sources grizzle's grammar refuses, each a construct a TimeBack caller writes: an unbalanced group, a lookahead, a
 * POSIX class, a backreference, `\s`, a letter's escape no table names, and a nested quantifier.
 */
const refusedSources = ["(abc", "a(?=b)", "[[:alpha:]]", "(a)\\1", "\\s+", "a\\y", "a++"] as const

/**
 * The alphabet's characters a stored title holds: each but the Kelvin sign, whose NFC is K, so no text in NFC holds it
 * (a pattern may name it, and folds it with k and K).
 */
const titleAlphabet = [
	0x6b, 0x4b, 0x73, 0x53, 0x17f, 0x3c3, 0x3c2, 0x3a3, 0x1c5, 0x1c6, 0x69, 0x49, 0x130, 0x131, 0x0a,
	0x30, 0x2d
] as const

/** A title of up to six characters in NFC each, none composing with its neighbour, so the title is in NFC. */
const titleGen: Gen<string> = map(array(element(titleAlphabet), { min: 0, max: 6 }), codePointsText)

/** A case: the titles stored, the source the call states, and the flags of the read it calls. */
interface CallPatternCase {
	readonly titles: ReadonlyArray<string>
	readonly source: string
	readonly flags: MatchFlags
}

export const callPatternCaseGen: Gen<CallPatternCase> = (source) => ({
	titles: source.draw(array(titleGen, { min: 0, max: 8 })),
	source: source.draw(
		weighted([
			[2, patternOver(alphabet)],
			[1, element(refusedSources)]
		])
	),
	flags: source.draw(element<MatchFlags>(["u", "su", "iu", "isu"]))
})

/** What a case reaches. */
export type Feature =
	| "a source admitted"
	| "a source refused"
	| "a title matched under i that case-sensitive matching refuses"
	| "a title refused"
	| "a pattern passed through three binds"

/** Whether grizzle admits the source under the flags, inside PostgreSQL's regex compile space. */
export const admitted = (c: CallPatternCase): boolean => admitIr(c.source, c.flags).ok

/** The titles' indexes whose title ECMAScript's RegExp under the case's flags finds a match in: the model's rows. */
export const matchedTitles = (c: CallPatternCase): ReadonlyArray<number> => {
	const test = jsMatcher(c.source, c.flags)
	return Arr.flatMap(c.titles, (title, i) => (test(title) ? [i] : []))
}

/** The documents a case stores, each its id by its title's index. */
export const docId = (i: number): string =>
	`00000000-0000-4000-8000-${Str.padStart(12, "0")(i.toString(16))}`

/** How the module's fixture is installed: its label and the programs its login's workload holds. */
export const callPatternInstall = Object.freeze({ label: "real", programs: readsByFlags })

/** Docs installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const callPatternTemplate = fixtureTemplate(import.meta, Docs, callPatternInstall)
