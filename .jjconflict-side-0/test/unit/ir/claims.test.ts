/**
 * A node's key claims (ir/keys.ts KeyClaim) read by the one reader of whether columns hold a key (heldKey) and narrowed
 * by the one decider of what a narrowing keeps (claimsWithin): each judges a key by every column of its classes and every
 * minimal key of its choices, never by the column or the key a claim is stated by.
 *
 * Oracle: every key the claim states, enumerated (a specification): of each choice one minimal key, of each class one
 * column. heldKey finds a key exactly when one of them is held, and the key it finds is one of them, held; claimsWithin
 * keeps the claim exactly then, its proof carried, and the keys the kept claim states are the claim's held keys.
 *
 * Features: a key kept only through another minimal key of its choice, only through another column of its class; a
 * claim held by none of its keys; one kept whole.
 */

import { assert } from "@bjornpagen/testing/assert"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { claimsWithin, heldKey, type KeyClaim } from "#compiler/ir/keys.ts"
import { statedKey } from "#test/support/fixtures/ir/build.ts"
import {
	claimSpace,
	type ClaimFeature,
	keyText,
	statedKeys
} from "#test/unit/ir/claims.fixtures.ts"

/** The proof every case's claim carries: claimsWithin carries it, and reads only the claim's choices. */
const { proof } = statedKey([statedFieldName("a")])

/**
 * A claim's keys are held, read and kept by every column of their classes and every minimal key of their choices: a
 * held key is found exactly when the claim states one, and a narrowing keeps exactly the claim's held keys.
 */
export const aClaimsKeyIsHeldAndKeptByEveryColumnOfItsClassesAndEveryMinimalKeyOfItsChoices =
	property.explore(claimSpace, {
		needs: {},
		check: (_, c: Case<ClaimFeature>) => (recipe) =>
			Effect.sync(() => {
				const held = new Set(recipe.held)
				const holds = (column: string) => held.has(column)
				const claim: KeyClaim = { choices: recipe.choices, proof }
				const stated = new Set(Arr.map(statedKeys(recipe.choices), keyText))
				const heldKeys = new Set(
					Arr.map(
						Arr.filter(statedKeys(recipe.choices), (k) => Arr.every(k, holds)),
						keyText
					)
				)
				const found = heldKey(recipe.choices, holds)
				if (heldKeys.size === 0) {
					assert.equal(found, undefined, "no key is found where the claim states none held")
				} else {
					assert.ok(
						found !== undefined,
						`a key is found where the claim states ${Arr.join([...heldKeys], " | ")}`
					)
					assert.ok(
						heldKeys.has(keyText(found)),
						`the key found, [${keyText(found)}], is one the claim states, held`
					)
				}
				const kept = claimsWithin([claim], holds)
				if (heldKeys.size === 0) {
					assert.deepEqual(kept, [], "a narrowing holding none of a claim's keys drops it")
					c.note("a claim held by none of its keys")
					return
				}
				const [narrowed, ...more] = kept
				assert.ok(
					narrowed !== undefined && more.length === 0,
					"a narrowing keeps a claim it holds a key of, once"
				)
				assert.equal(narrowed.proof, proof, "the kept claim carries its proof")
				assertThat(
					Arr.dedupe(Arr.map(statedKeys(narrowed.choices), keyText)),
					setOf([...heldKeys]),
					"the kept claim states the claim's held keys"
				)
				if (heldKeys.size === stated.size) {
					c.note("a claim kept whole")
				}
				if (
					Arr.some(
						recipe.choices,
						([first, ...rest]) =>
							!Arr.every(first, (members) => Arr.some(members, holds)) &&
							Arr.some(rest, (classes) => Arr.every(classes, (members) => Arr.some(members, holds)))
					)
				) {
					c.note("a key kept only through another minimal key of its choice")
				}
				if (
					Arr.some(recipe.choices, (alternatives) =>
						Arr.some(
							alternatives,
							(classes) =>
								Arr.every(classes, (members) => Arr.some(members, holds)) &&
								Arr.some(classes, ([first]) => !holds(first))
						)
					)
				) {
					c.note("a key kept only through another column of its class")
				}
			}),
		oracle: {
			kind: "specification",
			name: "every key the claim states, of each choice one minimal key and of each class one column, enumerated"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/keys.ts",
				original: "\t\t\t\t\tmembers.filter(holds)\n",
				replacement: "\t\t\t\t\t(holds(members[0]) ? members : [])\n",
				why: "A narrowing judges each class by the column it is stated by, as restrictMeta and the source narrowing did by a proof's key: a class held through another of its columns is dropped, and a claim held through it with it."
			},
			{
				file: "packages/engine/src/ir/keys.ts",
				original:
					"\t\tconst choices = claim.choices.map((alternatives): ReadonlyArray<KeyClasses> =>\n\t\t\talternatives.flatMap(",
				replacement:
					"\t\tconst choices = claim.choices.map((alternatives): ReadonlyArray<KeyClasses> =>\n\t\t\talternatives.slice(0, 1).flatMap(",
				why: "A narrowing judges each choice by the minimal key it is stated by: a choice held through another of its minimal keys is dropped, the narrowing of the composed rewrites' lateFetch that lost its stage's key."
			},
			{
				file: "packages/engine/src/ir/keys.ts",
				original: "\t\t\t\tclasses.map((members) => members.find(holds))\n",
				replacement:
					"\t\t\t\tclasses.map((members) => (holds(members[0]) ? members[0] : undefined))\n",
				why: "The reader of a held key judges each class by the column it is stated by: a key held through another of its class's columns is not found."
			},
			{
				file: "packages/engine/src/ir/keys.ts",
				original: "\t\tconst found = alternatives\n\t\t\t.map(",
				replacement: "\t\tconst found = alternatives\n\t\t\t.slice(0, 1)\n\t\t\t.map(",
				why: "The reader of a held key judges each choice by the minimal key it is stated by: a key held through another minimal key of its choice is not found."
			}
		]
	})
