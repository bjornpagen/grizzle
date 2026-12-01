/** What the property of schema-of.test.ts reads: its domains, their schemas, the template it installs, its space. */

import { array, characterOf, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { schemaOf } from "#adapter/public/domain.ts"
import { Logic, Num, Text } from "#compiler/public/compute.ts"
import { domain, int4, int8 } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"

const sittingKeyKey = Symbol("SittingKey")
const gradeRankKey = Symbol("GradeRank")
const handleKey = Symbol("Handle")

/** qti-pie's SittingKey: any nonnegative int8. */
const SittingKey = domain<typeof sittingKeyKey>()("SittingKey", int8, (k) =>
	Num.within(k, 0n, 2n ** 63n - 1n)
)

/** metis's GradeRank: pre-kindergarten -1, kindergarten 0, then 1 to 12, an int4. */
const GradeRank = domain<typeof gradeRankKey>()("GradeRank", int4, (g) =>
	Logic.and([Logic.ge(g, -1), Logic.le(g, 12)])
)

/** A handle: one to eight lowercase letters, its base's pattern, and at most four characters, its own predicate. */
const Handle = domain<typeof handleKey>()("Handle", str.regex("^[a-z]{1,8}$"), (v) =>
	Logic.le(Text.charLength(v), 4)
)

/** Each domain's schema, built by its key's holder. */
export const schemas = Object.freeze({
	SittingKey: schemaOf(SittingKey, sittingKeyKey),
	GradeRank: schemaOf(GradeRank, gradeRankKey),
	Handle: schemaOf(Handle, handleKey)
})

/** A relation holding each domain, so the installation creates each as PostgreSQL's DOMAIN. */
const Held = relation("Held", { stage: SittingKey, grade: GradeRank, handle: Handle }, ["stage"])

const Domains = schema("Domains", [Held], [])

/** Domains installed as `grizzle generate` drafts it, once per member: the template every case's transaction reads. */
export const domainsTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "schema of",
	fixture: Domains,
	programs: {},
	contexts: [],
	label: "schema_of",
	ambient: ordinarySession
})

/** A value drawn for one domain: its domain's name, and the value a caller hands the domain's schema. */
export type Drawn =
	| { readonly domain: "SittingKey"; readonly value: bigint }
	| { readonly domain: "GradeRank"; readonly value: number }
	| { readonly domain: "Handle"; readonly value: string }

/** A bigint about a power of two, by sign, exponent and a step of at most two: int8's edges, the key's and far past. */
const bigintGen: Gen<bigint> = (source) => {
	const negative = source.draw(int(0, 1)) === 1
	const exponent = source.draw(int(0, 65))
	const step = source.draw(int(-2, 2))
	return (negative ? -1n : 1n) * 2n ** BigInt(exponent) + BigInt(step)
}

/** A number about GradeRank's range and int4's edges, a half among them, which no int4 is. */
const gradeGen: Gen<number> = (source) => {
	switch (source.draw(int(0, 2))) {
		case 0:
			return source.draw(int(-3, 14))
		case 1:
			return (source.draw(int(0, 1)) === 1 ? -1 : 1) * 2 ** 31 + source.draw(int(-1, 1))
		default:
			return source.draw(int(-3, 14)) + 0.5
	}
}

/**
 * A text of up to ten characters of lowercase letters and an uppercase one: inside the pattern and the predicate, past
 * the predicate's four characters, outside the pattern and empty. No NUL, which no jsonb nor text parameter carries
 * to PostgreSQL.
 */
const textGen: Gen<string> = (source) =>
	Arr.join(source.draw(array(characterOf(["a", "b", "Z"]), { min: 0, max: 10 })), "")

const drawnGen: Gen<Drawn> = (source) => {
	switch (source.draw(int(0, 2))) {
		case 0:
			return { domain: "SittingKey", value: source.draw(bigintGen) }
		case 1:
			return { domain: "GradeRank", value: source.draw(gradeGen) }
		default:
			return { domain: "Handle", value: source.draw(textGen) }
	}
}

/** A case: one to twelve values, each of one domain, asked of PostgreSQL in one statement. */
export const space: Gen<Arr.NonEmptyReadonlyArray<Drawn>> = (source) =>
	Arr.prepend(source.draw(array(drawnGen, { min: 0, max: 11 })), source.draw(drawnGen))
