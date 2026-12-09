/**
 * A declared digest of a term is the digest of every text generated as that term (ir/law.ts textDigestsOf): over
 * T(k, x) whose texts `a` and `b` are both generated as `Text.lowerAscii(x)` and whose `h` is
 * `Crypto.sha256(Text.lowerAscii(x))`, a served read that binds either text by equality, a literal or a parameter,
 * seeks by h: it installs, and the one index created on T holds h and neither text. The relation's digests named the
 * first text generated as the term alone, so a read of the second was refused as UnrepresentableKey
 * (`undeclaredDigest`), naming it with no digest.
 *
 * Oracle: the rule restated: h = sha256(lowerAscii(x)) = sha256(a) = sha256(b), so each text has h as its digest, and
 * a lookup binding a text of no byte bound seeks by its digest. The box: each text by each form, exhausted (4 cases).
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { succeeded } from "#test/support/assert.ts"
import {
	installSharedCase,
	type SharedCase,
	sharedCaseGen,
	type SharedForm
} from "#test/unit/physical/shared-term-digests.fixtures.ts"

type SharedFeature = SharedForm | "the first text" | "the second text"

/** A read that binds either of two texts generated as one term seeks by that term's declared digest. */
export const aReadThatBindsEitherOfTwoTextsGeneratedAsOneTermSeeksByThatTermsDeclaredDigest =
	property.exhaust(finite(sharedCaseGen), {
		box: "each text generated as the term, by a literal or a parameter",
		needs: {},
		situations: [
			"a literal",
			"a parameter",
			"the first text",
			"the second text"
		] satisfies ReadonlyArray<Reached<SharedFeature>>,
		check: (_, c: Case<SharedFeature>) => (s: SharedCase) =>
			Effect.sync(() => {
				const installation = succeeded(installSharedCase(s), "the case's installation")
				const created = Arr.filter(
					installation.indexes,
					(x) => x.relation === "T" && x.index.kind === "created"
				)
				const [index, ...others] = created
				assert.ok(index !== undefined && others.length === 0, "one index created for the read of T")
				const held = Arr.map(index.keys, (k) => (k.column.kind === "field" ? k.column.field : ""))
				assert.ok(
					Arr.contains(held, "h"),
					`the index holds the term's digest h (${Arr.join(held, ", ")})`
				)
				assert.ok(
					!Arr.contains(held, "a") && !Arr.contains(held, "b"),
					`the index holds neither text (${Arr.join(held, ", ")})`
				)
				c.noteAll([s.form, s.text === "a" ? "the first text" : "the second text"])
			}),
		oracle: {
			kind: "specification",
			name: 'docs/limits.md "Keys and indexes": a digest of a term is every text\'s generated as it, and a lookup binding a text of no byte bound seeks by its declared digest'
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/law.ts",
				original: "\t\tfor (const text of sources ?? []) {",
				replacement: "\t\tfor (const text of (sources ?? []).slice(0, 1)) {",
				why: "A term's digest is the first text generated as the term's alone, so a read of the second is refused undigested."
			}
		]
	})
