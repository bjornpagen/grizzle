/**
 * A canonical relation's name reads each merge's projection as its check stated it, never the canonical zero a merge
 * settles its terms to (check/merge.ts canonicalMerges): a canonical zero spells a value its stated term already is
 * under PostgreSQL's equality, so how a merge spells it is the compiler's, and no change to it renames a relation, drops
 * its table or refills it. A completed order, which decides the rows a take keeps, stays in the name
 * (form-claims.test.ts).
 *
 * Property: Top, a union of K's float x copied into x0 and x1 and of one float literal at both per row of G (qti-pie's
 * union arm that writes float 0 at two columns), is named by the digest of its definition read as its check stated it
 * (check/complete.ts statedRoot), a DAG that holds no canonical zero, since Top states none; and its
 * definition as checked, its merge settled, holds canonical zeros and digests to another form, so the case is one a
 * merge settles, and a name that read it would move with every change to how a merge spells a term.
 *
 * Box, exhausted: the second arm's literal, each zero, a number and each float a word names (merge-spelling.fixtures.ts).
 *
 * Oracle: specification, a relation's name is its definition as stated, which no settlement of a merge enters.
 *
 * Features: each literal.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, String as Str } from "effect"
import {
	formsOf,
	keyedDraftOf,
	keyedFormsOf,
	seconds
} from "#test/unit/analysis/derived/merge-spelling.fixtures.ts"

type Feature = "+0" | "-0" | "a number" | "NaN" | "Infinity" | "-Infinity"

const featureOf = (literal: number): Feature =>
	Number.isNaN(literal)
		? "NaN"
		: literal === Number.POSITIVE_INFINITY
			? "Infinity"
			: literal === Number.NEGATIVE_INFINITY
				? "-Infinity"
				: Object.is(literal, -0)
					? "-0"
					: literal === 0
						? "+0"
						: "a number"

/** A canonical relation's name reads its merges as stated, whatever term a merge settles each output to. */
export const aCanonicalRelationsNameReadsEachMergeAsStatedSoNoSettlementOfAMergeRenamesIt =
	property.exhaust(
		finite((source) => source.draw(element(seconds))),
		{
			needs: {},
			situations: ["+0", "-0", "a number", "NaN", "Infinity", "-Infinity"] satisfies ReadonlyArray<
				Reached<Feature>
			>,
			check: (_, c: Case<Feature>) => (second) =>
				Effect.sync(() => {
					c.note(featureOf(second))
					const forms = formsOf(second)
					assert.equal(
						forms.named,
						forms.stated.digest,
						"Top is named by its definition read as its check stated it"
					)
					assert.equal(
						forms.stated.zeros,
						0,
						"Top's definition read as stated holds no canonical zero: Top states none"
					)
					assert.ok(
						forms.settled.zeros > 0 && forms.settled.digest !== forms.stated.digest,
						"Top's definition as checked settles its merge to canonical zeros, a form other than the one it is named by"
					)
				}),
			oracle: {
				kind: "specification",
				name: "a relation's name is its definition as stated, which no settlement of a merge enters"
			},
			box: "Top a union of K's float x copied into x0 and x1 and of one float literal at both per row of G: each zero, 1.5, NaN and each infinity",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/analysis/schema.ts",
					original: "\t\t\t\t\t\tdigest: unwrap(digests.of(imported.stated.root)),\n",
					replacement: "\t\t\t\t\t\tdigest: unwrap(digests.of(imported.checked.dag.root)),\n",
					why: "A relation is named by its definition as checked, its merge settled: Top's name digests the canonical zero a merge spells K's x as, so a change to how a merge settles a term renames Top, drops its table and fills it again."
				},
				{
					file: "packages/engine/src/check/complete.ts",
					original: "\t\t\t\t: { ...body, out: projection.out }\n",
					replacement: "\t\t\t\t: body\n",
					why: "A merge's projection is stated with the outputs it settled to: Top's definition as stated holds the canonical zeros, and its name digests them, as checked."
				}
			]
		}
	)

/**
 * A key that changes what a merge settles renames no relation: Top, R's g and f, settles f to its canonical zero where R
 * holds no key of g and keeps it where it does (merge-spelling.fixtures.ts keyedTop), and is named alike either way,
 * since a key is a fact proven of the rows, never part of what they are (ir/dag-digest.ts rowsNode). At main before
 * this, a key of g renamed Top's table.
 */
export const aKeyThatChangesWhatAMergeSettlesRenamesNoRelation = property.exhaust(
	finite((source) => source.draw(element([false, true] as const))),
	{
		needs: {},
		situations: ["R keyed by g", "R keyed by id alone"] satisfies ReadonlyArray<
			Reached<"R keyed by g" | "R keyed by id alone">
		>,
		check: (_, c: Case<"R keyed by g" | "R keyed by id alone">) => (keyed) =>
			Effect.sync(() => {
				c.note(keyed ? "R keyed by g" : "R keyed by id alone")
				const at = keyedFormsOf(keyed)
				const other = keyedFormsOf(!keyed)
				assert.equal(at.named, other.named, "Top is named alike whether R holds a key of g or not")
				assert.notEqual(
					at.settled,
					other.settled,
					"R's key of g changes what Top's merge settles, so its definition as checked digests apart"
				)
			}),
		oracle: {
			kind: "specification",
			name: "a key is a fact proven of the rows, never part of what they are, so it names no relation"
		},
		box: "Top, R's g and f, with R keyed by g or by its id alone",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/schema.ts",
				original: "\t\t\t\t\t\tdigest: unwrap(digests.of(imported.stated.root)),\n",
				replacement: "\t\t\t\t\t\tdigest: unwrap(digests.of(imported.checked.dag.root)),\n",
				why: "A relation is named by its definition as checked: R's key of g keeps the f Top's merge settled without it, so the key renames Top, drops its table and fills it again."
			}
		]
	}
)

/**
 * A key that changes what a merge settles drafts no rebuild of a stored relation: adding R's key of (doc, a, z) under a
 * stored Top (merge-spelling.fixtures.ts storedTop) settles Top's merge apart, its definition as checked digesting
 * otherwise, while its name and its meaning (physical/derived/meaning.ts) read it as stated, so the draft that adds the
 * key creates its index and replaces the upkeep that reads it, and drops, creates and fills no table. At main before
 * this, the draft dropped Top's table, created it again and filled it.
 */
export const aKeyThatChangesWhatAMergeSettlesDraftsNoRebuildOfAStoredRelation = property.exhaust(
	finite((source) => source.draw(element([0] as const))),
	{
		needs: {},
		situations: ["the key added"] satisfies ReadonlyArray<Reached<"the key added">>,
		check: (_, c: Case<"the key added">) => () =>
			Effect.sync(() => {
				c.note("the key added")
				const draft = keyedDraftOf()
				assert.deepEqual(
					draft.holdings,
					["stored", "stored"],
					"Top is stored with the key and without it"
				)
				assert.notEqual(
					draft.settled[0],
					draft.settled[1],
					"R's key changes what Top's merge settles, so its definition as checked digests apart"
				)
				assert.ok(
					!Str.includes("DROP TABLE")(draft.sql) && !Str.includes("CREATE TABLE")(draft.sql),
					`the draft that adds R's key drops and creates no table:\n${draft.sql}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a key is a fact proven of the rows, never part of what they are, so it fills no stored relation again"
		},
		box: "a stored Top, R's a and z at each doc where S holds a, the draft that adds R's key of (doc, a, z)",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/derived/meaning.ts",
				original: "\t\t\t\t{ dag: a.stated, params: a.query.params },\n",
				replacement: "\t\t\t\ta.query,\n",
				why: "A stored relation's meaning digests its definition as checked: R's key settles Top's merge apart, so the draft that adds it drops Top's table, creates it again and fills it."
			}
		]
	}
)
