/**
 * A text has at most one declared SHA-256 digest (ir/law.ts textDigestsOf): a relation that declares one digest of a
 * text, of the text field itself or of the term the text is generated as, compiles, and one that declares two is
 * refused at admission as a MalformedDescription naming the relation, the text and both digests in declared order.
 * The digests were a map kept by the first in declared order, so the field order of a schema silently decided which
 * digest every read of the text sought by, possibly an unkeyed one over a keyed one.
 *
 * Oracle: the rule restated: one digest admitted, two refused naming both. The box: each spelling of the digests (of
 * the field, of its term), one or two of them, exhausted (4 cases).
 */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { parseSchemaInput } from "#compiler/program/input.ts"
import { Crypto, Text } from "#compiler/public/compute.ts"
import { generated, int4, sha256 } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { refused, succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { ownInput } from "#test/support/policy.ts"

/** A text of any length, which no B-tree entry holds, of code points below U+0300, so its ASCII case fold is proved in
 * NFC (check/nfc.ts). */
const Path = str.regex("^[\\u0001-\\u02ff]*$")

/** How a digest is spelled: of the text field `t` itself, or of the term `t` is generated as. */
const spellings = ["of the field", "of its term"] as const
type Spelling = (typeof spellings)[number]

/** A case: how its digests are spelled, and how many of the text it declares. */
interface DigestCase {
	readonly spelling: Spelling
	readonly digests: 1 | 2
}

const digestCaseGen = finite((source): DigestCase => ({
	spelling: source.draw(element(spellings)),
	digests: source.draw(element([1, 2] as const))
}))

/**
 * T keyed by k, its text `t` and the case's digests `d0` (and `d1`), each SHA-256: of the written field `t` itself,
 * `Crypto.sha256(row.t)`, or, where `t` is generated as `Text.lowerAscii(x)`, of that term; compiled as its
 * installation.
 */
const install = (c: DigestCase) => {
	const T =
		c.spelling === "of the field"
			? relation.generated("T", { k: int4, t: Path }, ["k"], (row) => {
					const d = generated(sha256, Crypto.sha256(row.t))
					return c.digests === 1 ? { d0: d } : { d0: d, d1: d }
				})
			: relation.generated("T", { k: int4, x: Path }, ["k"], (row) => {
					const t = generated(Path, Text.lowerAscii(row.x))
					const d = generated(sha256, Crypto.sha256(Text.lowerAscii(row.x)))
					return c.digests === 1 ? { t, d0: d } : { t, d0: d, d1: d }
				})
	return Result.flatMap(
		Result.flatMap(parseSchemaInput(schema("OneDigest", [T], [])), ownInput),
		(owned) => fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
	)
}

type DigestFeature = `${"admitted" | "refused"}: ${Spelling}`

/** A relation declaring one SHA-256 digest of a text compiles, and one declaring two is refused naming both. */
export const aRelationDeclaringOneSha256DigestOfATextCompilesAndOneDeclaringTwoIsRefusedNamingBoth =
	property.exhaust(digestCaseGen, {
		box: "each spelling of the digests, of the text field or of its term, one or two of them",
		needs: {},
		situations: [
			"admitted: of the field",
			"admitted: of its term",
			"refused: of the field",
			"refused: of its term"
		] satisfies ReadonlyArray<Reached<DigestFeature>>,
		check: (_, c: Case<DigestFeature>) => (d: DigestCase) =>
			Effect.sync(() => {
				const outcome = install(d)
				if (d.digests === 1) {
					succeeded(outcome, `one digest ${d.spelling}: admitted`)
					c.note(`admitted: ${d.spelling}`)
					return
				}
				const { reason } = refused(outcome, "MalformedDescription", `two digests ${d.spelling}`)
				assert.deepEqual(reason.what, {
					kind: "secondDigest",
					relation: "T",
					text: "t",
					digests: ["d0", "d1"]
				})
				c.note(`refused: ${d.spelling}`)
			}),
		oracle: {
			kind: "specification",
			name: 'docs/limits.md "Keys and indexes" restated: a text has one declared digest, a second of it refused naming both'
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/law.ts",
				original: "\t\t\tif (declared !== undefined) {\n",
				replacement: "\t\t\tif (declared !== undefined && declared === text.name) {\n",
				why: "A second digest of a text is admitted, the later one replacing the first, so declared order decides which digest a read seeks by."
			}
		]
	})
