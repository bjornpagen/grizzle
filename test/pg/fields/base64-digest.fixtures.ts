/**
 * What base64-digest.test.ts reads: a schema of one relation, a read whose head is the SHA-256 PostgreSQL computes over
 * the bytes a call sends as base64, and the bytes and spellings its cases draw.
 */

import { array, element, type Gen, int, map, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr, String as Str } from "effect"
import { Bytes, Crypto } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { base64Text, str } from "#compiler/public/text.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"

/** One row, so the read delivers its head once a call. */
const One = relation("One", { id: int4 }, ["id"])

export const Ones = schema("Base64Digest", [One], [])

/** The digest PostgreSQL computes over the bytes the call's `sent` spells as base64. */
const digest = query(Ones).rule((r) => {
	const { id } = v(One, "one")
	return r
		.match(One, { id })
		.find({ id, sent: Crypto.sha256(Bytes.fromBase64(param("sent", str.matches(base64Text)))) })
})

/** How the module's fixture is installed: its label and the programs its login's workload holds. */
export const base64Install = Object.freeze({
	label: "base64_digest",
	programs: Object.freeze({ digest })
})

/** Ones installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const base64Template = fixtureTemplate(import.meta, Ones, base64Install)

/**
 * The bytes a case sends: UTF-8 of a text in no NFC (e and U+0301, the angstrom sign U+212B, a Hangul jamo pair), of
 * NUL and of every byte, each length class mod 3, and arbitrary bytes.
 */
const sentBytes: Gen<Uint8Array<ArrayBuffer>> = weighted([
	[
		2,
		map(
			array(element(["é", "Å", "가", "a", "é", "\0", "\u{1f600}"]), {
				min: 0,
				max: 6
			}),
			(parts) => new TextEncoder().encode(Arr.join(parts, ""))
		)
	],
	[2, map(array(int(0, 255), { min: 0, max: 40 }), (bs) => Uint8Array.from(bs))]
])

/** A case: the bytes, and how the call spells them: as their canonical base64, or as a spelling the form refuses. */
export interface Base64Case {
	readonly bytes: Uint8Array<ArrayBuffer>
	readonly spelling: "canonical" | "unpadded" | "line break" | "not base64"
}

export const base64CaseGen: Gen<Base64Case> = (source) => ({
	bytes: source.draw(sentBytes),
	spelling: source.draw(
		weighted<Base64Case["spelling"]>([
			[6, element(["canonical"])],
			[1, element(["unpadded"])],
			[1, element(["line break"])],
			[1, element(["not base64"])]
		])
	)
})

/** The text a case's call states, and whether it is canonical base64. */
export const sentText = (k: Base64Case): { readonly text: string; readonly canonical: boolean } => {
	const text = k.bytes.toBase64()
	switch (k.spelling) {
		case "canonical":
			return { text, canonical: true }
		case "unpadded":
			return { text: Str.replaceAll("=", "")(text), canonical: !Str.includes("=")(text) }
		case "line break":
			return text.length < 4
				? { text, canonical: true }
				: { text: `${Str.slice(0, 2)(text)}\n${Str.slice(2)(text)}`, canonical: false }
		case "not base64":
			return { text: `${text}*`, canonical: false }
	}
}

/** What a case reaches. */
export type Base64Feature =
	| "bytes in no NFC sent"
	| "a canonical text digested"
	| "a spelling refused"
