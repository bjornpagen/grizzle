/**
 * What the property of srcset.test.ts reads: its fixture, each read of a srcset split under its name, its box and the
 * models it judges by.
 */

import { array, element, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Order, String as Str } from "effect"
import { jsonText } from "#compiler/core/trusted.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Type } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param as queryParam, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { regexField } from "#compiler/text/field.ts"
import { type SrcsetRead, srcsetOf } from "#test/support/oracle/reference/evaluate.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"

/**
 * The characters every text is drawn of: a letter, a dot, a comma, a space, a tab, a form feed (HTML's whitespace and
 * no XML character), each parenthesis, a two-byte é and a four-byte character beyond the BMP, a pair of UTF-16 code
 * units.
 */
const characters = ["a", ".", ",", " ", "\t", "\f", "(", ")", "é", "😀"] as const

/** A text of those characters, within 64 bytes: what every drawn text is. */
const Drawn = str.and(str.bytes(64), regexField<string>("^[a.,\\t\\f ()é😀]*$", ["u"]))

/** A lead or a trail as the HTML Standard reads one: ASCII whitespace and commas, within the text's 64 bytes. */
const Gap = str.and(str.bytes(64), regexField<string>("^[\\t\\n\\f\\r ,]*$", ["u"]))

/** A url: a run of no ASCII whitespace that starts and ends with no comma, within the text's 64 bytes. */
const Url = str.and(
	str.bytes(64),
	regexField<string>("^[^\\t\\n\\f\\r ,](?:[^\\t\\n\\f\\r ]*[^\\t\\n\\f\\r ,])?$", ["u"])
)

/**
 * A descriptor: empty, or an ASCII whitespace and then every character to the first comma outside parentheses, a `(`
 * holding every character to the first `)` after it, or to the end where none closes it, within the text's 64 bytes.
 */
const Descriptor = str.and(
	str.bytes(64),
	regexField<string>("^(?:[\\t\\n\\f\\r ](?:[^,(]|\\([^)]*\\)?)*)?$", ["u"])
)

/** Each srcset read, by its id. */
const Written = relation("Written", { id: int4, text: Drawn }, ["id"])

/** A relation holding each type a read casts into, so the installation installs its domain. */
const Held = relation(
	"Held",
	{ id: int4, gap: Gap, url: Url, descriptor: Descriptor, drawn: Drawn },
	["id"]
)

export const Srcsets = schema("Srcsets", [Written, Held], [])

/**
 * The reads a case holds to the models, each under its name in the workload, beside the load of its facts:
 *
 * - each text's image candidates, by their places, and its trail;
 * - the candidates and the trail cast, each lead and trail into Gap, each url into Url and each descriptor into
 *   Descriptor, which compile only where the checker types each piece in its language over the text's characters and
 *   within the text's bytes;
 * - the texts that hold no candidate, a negation of the split, and the parameter `text`'s candidates and trail.
 */
const programs = Object.freeze({
	load: ChangeSet.empty(Srcsets).insert(Written, []),
	candidates: query(Srcsets).rule((r) => {
		const { id, text } = v(Written, "w")
		const split = r.srcset(text)
		const { at, lead, url, descriptor } = v(split, "c")
		return r
			.match(Written, { id, text })
			.match(split, { at, lead, url, descriptor })
			.find({ id, at, lead, url, descriptor })
	}),
	trails: query(Srcsets).rule((r) => {
		const { id, text } = v(Written, "w")
		const after = r.srcsetTrail(text)
		const { trail } = v(after, "t")
		return r.match(Written, { id, text }).match(after, { trail }).find({ id, trail })
	}),
	candidatesCast: query(Srcsets).rule((r) => {
		const { id, text } = v(Written, "w")
		const split = r.srcset(text)
		const { at, lead, url, descriptor } = v(split, "c")
		return r
			.match(Written, { id, text })
			.match(split, { at, lead, url, descriptor })
			.find({
				id,
				at,
				lead: Type.cast(lead, Gap),
				url: Type.cast(url, Url),
				descriptor: Type.cast(descriptor, Descriptor)
			})
	}),
	trailsCast: query(Srcsets).rule((r) => {
		const { id, text } = v(Written, "w")
		const after = r.srcsetTrail(text)
		const { trail } = v(after, "t")
		return r
			.match(Written, { id, text })
			.match(after, { trail })
			.find({ id, trail: Type.cast(trail, Gap) })
	}),
	none: query(Srcsets).rule((r) => {
		const { id, text } = v(Written, "w")
		return r
			.match(Written, { id, text })
			.where(r.not(r.srcset(text), {}))
			.find({ id })
	}),
	param: query(Srcsets).rule((r) => {
		const split = r.srcset(queryParam("text", Drawn))
		const { at, lead, url, descriptor } = v(split, "c")
		return r.match(split, { at, lead, url, descriptor }).find({ at, lead, url, descriptor })
	}),
	paramTrail: query(Srcsets).rule((r) => {
		const after = r.srcsetTrail(queryParam("text", Drawn))
		const { trail } = v(after, "t")
		return r.match(after, { trail }).find({ trail })
	})
})

/** How the module's fixture is installed: its label and the programs its login's workload holds. */
export const srcsetsInstall = Object.freeze({ label: "srcsets", programs })

/** Srcsets installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const srcsetsTemplate = fixtureTemplate(import.meta, Srcsets, srcsetsInstall)

/** A text of up to `max` of the characters, each repeated, leading and trailing among them. */
const textOf =
	(max: number): Gen<string> =>
	(s) =>
		Arr.join(s.draw(array(element(characters), { min: 0, max })), "")

/** A case: the texts it writes, one to six, and the parameter text. */
export interface SrcsetCase {
	readonly texts: Arr.NonEmptyReadonlyArray<string>
	readonly text: string
}

/** One to `max` draws of `gen`. */
const nonEmpty =
	<A>(gen: Gen<A>, max: number): Gen<Arr.NonEmptyReadonlyArray<A>> =>
	(s) => [s.draw(gen), ...s.draw(array(gen, { min: 0, max: max - 1 }))]

export const caseGen: Gen<SrcsetCase> = (s) => ({
	texts: s.draw(nonEmpty(textOf(14), 6)),
	text: s.draw(textOf(s.draw(int(0, 10))))
})

/** A case's facts: its texts, each by its id from 1. */
export const factsOf = (c: SrcsetCase) => ({
	Written: Arr.map(c.texts, (text, i) => ({ id: i + 1, text }))
})

/** A candidate row of a text, by its id and its place. */
interface CandidateRow {
	readonly id: number
	readonly at: bigint
	readonly lead: string
	readonly url: string
	readonly descriptor: string
}

/** Candidate rows, each written as its identity, so a set of them compares in one order. */
export const candidatesText = (rows: Iterable<CandidateRow>): ReadonlyArray<string> =>
	Arr.sort(
		Arr.map(
			Arr.fromIterable(rows),
			(r) => `${r.id} ${r.at} ${jsonText(r.lead)} ${jsonText(r.url)} ${jsonText(r.descriptor)}`
		),
		Order.String
	)

/** The model's candidates of the texts (srcsetOf), each by its text's id and its place. */
export const candidatesModel = (texts: ReadonlyArray<string>) =>
	candidatesText(
		Arr.flatMap(texts, (text, i) =>
			Arr.map(srcsetOf(text).candidates, (c, at) => ({ id: i + 1, at: BigInt(at), ...c }))
		)
	)

/** Trail rows, each written as its identity. */
export const trailsText = (
	rows: Iterable<{ readonly id: number; readonly trail: string }>
): ReadonlyArray<string> =>
	Arr.sort(
		Arr.map(Arr.fromIterable(rows), (r) => `${r.id} ${jsonText(r.trail)}`),
		Order.String
	)

/** The model's trails of the texts (srcsetOf), each by its text's id: every text has one. */
export const trailsModel = (texts: ReadonlyArray<string>) =>
	trailsText(Arr.map(texts, (text, i) => ({ id: i + 1, trail: srcsetOf(text).trail })))

/** The ids of the texts the model reads no candidate in. */
export const noneModel = (texts: ReadonlyArray<string>): ReadonlyArray<number> =>
	Arr.flatMap(texts, (text, i) => (srcsetOf(text).candidates.length === 0 ? [i + 1] : []))

/** The ids of rows, in order. */
export const idsText = (rows: Iterable<{ readonly id: number }>): ReadonlyArray<number> =>
	Arr.sort(
		Arr.map(Arr.fromIterable(rows), (r) => r.id),
		Order.Number
	)

/**
 * A text rebuilt from its served pieces: each candidate's lead, url and descriptor in place order, then its trail, which
 * is the text itself wherever the split cuts the text into its pieces.
 */
export const rebuilt = (candidates: ReadonlyArray<CandidateRow>, trail: string): string =>
	Arr.join(
		[
			...Arr.map(
				Arr.sort(
					candidates,
					Order.mapInput(Order.BigInt, (c: CandidateRow) => c.at)
				),
				(c) => `${c.lead}${c.url}${c.descriptor}`
			),
			trail
		],
		""
	)

export type SrcsetFeature =
	| "the empty text"
	| "a text of whitespace and commas alone"
	| "a url that ends with a comma"
	| "a comma inside a url"
	| "a comma inside parentheses"
	| "parentheses never closed"
	| "a closing parenthesis outside any"
	| "a form feed"
	| "a character beyond the BMP"
	| "a trail after the last candidate"
	| "several candidates"

/** Whether a url's run, before its commas were removed, ended with one: its descriptor empty and a comma after it. */
const commaEnded = (read: SrcsetRead, text: string): boolean =>
	Arr.some(
		Arr.scan(
			read.candidates,
			0,
			(end, c) => end + c.lead.length + c.url.length + c.descriptor.length
		),
		(end, i) =>
			i > 0 && read.candidates[i - 1]?.descriptor === "" && Str.slice(end, end + 1)(text) === ","
	)

/**
 * How a descriptor's parentheses stand, as the algorithm reads them, a `(` opening and the first `)` after it closing
 * them: whether a comma stands inside them, whether they are open at its end, and whether a `)` stands outside them.
 */
const parensOf = (
	descriptor: string
): {
	readonly commaInside: boolean
	readonly unclosed: boolean
	readonly closedOutside: boolean
} => {
	const read = Arr.reduce(
		Str.split(descriptor, ""),
		{ inside: false, commaInside: false, closedOutside: false },
		(state, c) => ({
			inside: state.inside ? c !== ")" : c === "(",
			commaInside: state.commaInside || (state.inside && c === ","),
			closedOutside: state.closedOutside || (!state.inside && c === ")")
		})
	)
	return { commaInside: read.commaInside, unclosed: read.inside, closedOutside: read.closedOutside }
}

/** The situations a case reaches. */
export const srcsetFeatures = (c: SrcsetCase): ReadonlyArray<SrcsetFeature> =>
	Arr.flatMap(Arr.append(c.texts, c.text), (text): ReadonlyArray<SrcsetFeature> => {
		const read = srcsetOf(text)
		const descriptors = Arr.map(read.candidates, (x) => x.descriptor)
		return [
			...(text === "" ? ["the empty text" as const] : []),
			...(text !== "" && read.candidates.length === 0
				? ["a text of whitespace and commas alone" as const]
				: []),
			...(commaEnded(read, text) ? ["a url that ends with a comma" as const] : []),
			...(Arr.some(read.candidates, (x) => Str.includes(",")(x.url))
				? ["a comma inside a url" as const]
				: []),
			...(Arr.some(descriptors, (d) => parensOf(d).commaInside)
				? ["a comma inside parentheses" as const]
				: []),
			...(Arr.some(descriptors, (d) => parensOf(d).unclosed)
				? ["parentheses never closed" as const]
				: []),
			...(Arr.some(descriptors, (d) => parensOf(d).closedOutside)
				? ["a closing parenthesis outside any" as const]
				: []),
			...(Str.includes("\f")(text) && read.candidates.length > 0 ? ["a form feed" as const] : []),
			...(Arr.some(read.candidates, (x) => Str.includes("😀")(x.url))
				? ["a character beyond the BMP" as const]
				: []),
			...(read.candidates.length > 0 && read.trail !== ""
				? ["a trail after the last candidate" as const]
				: []),
			...(read.candidates.length > 1 ? ["several candidates" as const] : [])
		]
	})
