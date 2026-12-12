/** What the property of computed-key-generation.test.ts reads: its box, the schema and write of each case, and the rule. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Crypto, Text } from "#compiler/public/compute.ts"
import { drawn, generated, int4, natural, sha256 } from "#compiler/public/fields.ts"
import { param } from "#compiler/public/query.ts"
import { fin, on, ordered, relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"

/** A text of any length, which no key may hold: what a key generation digests. */
const Path = str.regex("^.*$", "su")

/** Where R's primary key holds its key generation h, beside its caller field b. */
type Primary = "(b, h)" | "(h, b)" | "(h)"

/** Which of h's reads, p and x, the insert computes: both, which makes h the call's one value; neither, which leaves it
 * the host's; or p alone, which is neither. */
type Reads = "computed" | "stated" | "both"

/** Whether R's rows nest members of an ordered family, each carrying R's key, h among it. */
type Depth = 0 | 1

interface KeyedCase {
	readonly primary: Primary
	readonly reads: Reads
	readonly depth: Depth
}

export type KeyedFeature =
	| `primary ${Primary}`
	| "h over computed fields"
	| "h over stated fields"
	| "h over a computed and a stated field"
	| "members carrying h"

/**
 * Every case but R keyed by h alone over the computed field nesting members: there the whole key is the call's one
 * value, and a nesting keys its own rows by its key beyond its stamped fields, which it holds nonempty, so it dies at
 * write/family/nesting.ts keyedOf, as an owner keyed by a computed field alone does with no key generation
 * (docs/open-work.md CALL-KEYED-NESTING).
 */
export const keyedGen: Gen<KeyedCase> = (source) => {
	const primary = source.draw(element<Primary>(["(b, h)", "(h, b)", "(h)"]))
	const reads = source.draw(element<Reads>(["computed", "stated", "both"]))
	return {
		primary,
		reads,
		depth: primary === "(h)" && reads === "computed" ? 0 : source.draw(element<Depth>([0, 1]))
	}
}

export const keyedFeatures = (c: KeyedCase): ReadonlyArray<KeyedFeature> => [
	`primary ${c.primary}`,
	c.reads === "computed"
		? "h over computed fields"
		: c.reads === "stated"
			? "h over stated fields"
			: "h over a computed and a stated field",
	...(c.depth === 1 ? (["members carrying h"] as const) : [])
]

/**
 * The rule (docs/reads-and-writes.md "Writes", insertAllComputed): a key generation over computed fields alone is the
 * call's one value too, so the write compiles and binds, the record computing h beside p, and two rows of the call
 * that agree at the key's other fields are two facts of one key; one over a field its rows state alone the host fills,
 * as any key generation; one over both is neither, refused where the write compiles.
 */
export const verdictOf = (c: KeyedCase): Verdict =>
	c.reads === "both"
		? "refused"
		: c.reads === "stated"
			? "fills h"
			: c.primary === "(h)"
				? "two facts at the call's one h"
				: "computes h"

/** What a case's write does: binds, h computed by the call or filled by the host; refused at R's primary key, its two
 * rows the call's one h, which the host compares at the key's other fields, none; or refused where it compiles. */
type Verdict = "computes h" | "fills h" | "two facts at the call's one h" | "refused"

/**
 * The case's schema and write: R(b, p, x, y, h), h = sha256(p ‖ x), keyed as `primary` says, with a drawn count `ms` of
 * its members M(…R's key, at, v) at depth 1; its insert computing `y` and, as `reads` says, both of h's reads, `p`
 * alone, or neither, its rows stating b and the rest, two of them at two b and two x, each nesting members at depth 1.
 */
export const keyedOf = (c: KeyedCase) => {
	const fields = { b: int4, p: Path, x: Path, y: int4 }
	const s = ((): AnySchema => {
		if (c.depth === 0) {
			const R = relation.generated(
				"R",
				fields,
				c.primary === "(b, h)" ? ["b", "h"] : c.primary === "(h, b)" ? ["h", "b"] : ["h"],
				(row) => ({ h: generated(sha256, Crypto.sha256(Text.concat(row.p, row.x))) })
			)
			return schema("Keyed", [R], [])
		}
		const owned = { ...fields, ms: drawn(natural) }
		const member = { at: drawn(natural), v: int4 }
		switch (c.primary) {
			case "(b, h)": {
				const R = relation.generated("R", owned, ["b", "h"], (row) => ({
					h: generated(sha256, Crypto.sha256(Text.concat(row.p, row.x)))
				}))
				const M = relation("M", { b: int4, h: sha256, ...member }, ["b", "h", "at"])
				return schema("Keyed", [R, M], [ordered(on(M, "b", "h", "at"), fin(R, "ms"))])
			}
			case "(h, b)": {
				const R = relation.generated("R", owned, ["h", "b"], (row) => ({
					h: generated(sha256, Crypto.sha256(Text.concat(row.p, row.x)))
				}))
				const M = relation("M", { b: int4, h: sha256, ...member }, ["h", "b", "at"])
				return schema("Keyed", [R, M], [ordered(on(M, "h", "b", "at"), fin(R, "ms"))])
			}
			case "(h)": {
				const R = relation.generated("R", owned, ["h"], (row) => ({
					h: generated(sha256, Crypto.sha256(Text.concat(row.p, row.x)))
				}))
				const M = relation("M", { h: sha256, ...member }, ["h", "at"])
				return schema("Keyed", [R, M], [ordered(on(M, "h", "at"), fin(R, "ms"))])
			}
		}
	})()
	const nested = (n: number) =>
		c.depth === 1 ? { ms: Array.from({ length: n }, (_, v) => ({ v })) } : {}
	const y = param("y", int4)
	const changeSet = () => {
		const empty = ChangeSet.empty(s)
		switch (c.reads) {
			case "computed":
				return empty.insertAllComputed(
					{
						R: [
							{ b: 1, ...nested(2) },
							{ b: 2, ...nested(1) }
						]
					},
					{ y, p: param("p", Path), x: param("x", Path) }
				)
			case "both":
				return empty.insertAllComputed(
					{
						R: [
							{ b: 1, x: "a", ...nested(2) },
							{ b: 2, x: "b", ...nested(1) }
						]
					},
					{ y, p: param("p", Path) }
				)
			case "stated":
				return empty.insertAllComputed(
					{
						R: [
							{ b: 1, p: "a/b", x: "a", ...nested(2) },
							{ b: 2, p: "a/b", x: "b", ...nested(1) }
						]
					},
					{ y }
				)
		}
	}
	return { schema: s, changeSet, params: { y: 7, p: "a/b", x: "c" } }
}
