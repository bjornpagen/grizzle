/** What shared-term-digests.test.ts reads: its space, each case's schema and read, and its installation. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Crypto, Text } from "#compiler/public/compute.ts"
import { generated, int4, sha256 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { servingWith } from "#test/support/unit/workload/install.fixtures.ts"

/** A text of any length, which no B-tree entry holds, of code points below U+0300, so its ASCII case fold is proved in
 * NFC (check/nfc.ts). */
const Path = str.regex("^[\\u0001-\\u02ff]*$")

/** The text a case's read binds: either of the two texts generated as one term, the first declared or the second. */
const texts = ["a", "b"] as const

type SharedText = (typeof texts)[number]

/** How a case's read binds its text by equality: a literal or a parameter its match binds the text to. */
const forms = ["a literal", "a parameter"] as const

export type SharedForm = (typeof forms)[number]

export interface SharedCase {
	readonly text: SharedText
	readonly form: SharedForm
}

export const sharedCaseGen: Gen<SharedCase> = (source) => ({
	text: source.draw(element(texts)),
	form: source.draw(element(forms))
})

/**
 * T(k, x) keyed by k, `a` and `b` both generated as `Text.lowerAscii(x)`, and `h = Crypto.sha256(Text.lowerAscii(x))`:
 * h is the SHA-256 of the term a and b are each generated as, so it is the digest of both.
 */
const sharedSchema = () => {
	const T = relation.generated("T", { k: int4, x: Path }, ["k"], (row) => ({
		a: generated(Path, Text.lowerAscii(row.x)),
		b: generated(Path, Text.lowerAscii(row.x)),
		h: generated(sha256, Crypto.sha256(Text.lowerAscii(row.x)))
	}))
	return { T, schema: schema("SharedTermDigests", [T], []) }
}

/** The installation of the case's schema with its one served read of T, binding the case's text by its form. */
export const installSharedCase = (c: SharedCase) => {
	const { T, schema: Shared } = sharedSchema()
	const read = query(Shared).rule((r) => {
		const { k } = v(T, "t")
		const value = c.form === "a literal" ? "x" : param("t", Path)
		return r.match(T, c.text === "a" ? { k, a: value } : { k, b: value }).find({ k })
	})
	return servingWith(Shared, { read })
}
