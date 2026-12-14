/**
 * The catalog oracle's abstraction of an installation (test/support/pg/migrate/support.ts installationAbstraction)
 * reads a key as an installation-local lock text spells it, its length in characters and the key together
 * (write/borrow/lock.ts), as the key's one token: two installations under keys of different lengths read alike there,
 * and nothing else is loosened. Over the crossing property's schema drafted under three keys, `alpha` and `betagamma`
 * of different lengths and `delta` of alpha's length:
 *
 * - **Alike.** A lock text over alpha's key and the same text over betagamma's read alike, each under its own
 *   installation's abstraction.
 * - **A body that differs still differs.** The same lock text over another relation (`5:Items` for `4:Item`) reads
 *   apart.
 * - **A key of the same length that is not the installation's still differs.** delta's key in alpha's lock text, under
 *   alpha's abstraction, reads apart from alpha's own, and apart from betagamma's under its own: only the
 *   installation's own key is its token.
 *
 * Oracle: the abstraction's outputs compared as text.
 */
import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { crossingPlanOf } from "#test/pg/migrate/crossing.fixtures.ts"
import { installationAbstraction } from "#test/support/pg/migrate/support.ts"

type AbstractionFeature =
	| "keys of two lengths alike"
	| "a differing body apart"
	| "a foreign key apart"

/** A lock text as write/borrow/lock.ts spells one: the key and the unit, each by its length and its characters. */
const lockText = (key: string, unit: string): string =>
	`'${key.length}:${key}${unit.length}:${unit}'`

/** The abstraction of the installation key `key` keys holds the lock texts of its own key alone as its token. */
export const theKeyTokenReadsKeysOfTwoLengthsAlikeAndLoosensNothingElse = property.exhaust(
	finite(() => "alpha, betagamma and delta"),
	{
		needs: {},
		situations: ["keys of two lengths alike", "a differing body apart", "a foreign key apart"],
		box: "the crossing property's schema drafted under alpha, betagamma and delta",
		check: (_, c: Case<AbstractionFeature>) => () =>
			Effect.gen(function* () {
				const alpha = installationAbstraction(
					(yield* crossingPlanOf("alpha", "repinned")).installation
				)
				const beta = installationAbstraction(
					(yield* crossingPlanOf("betagamma", "repinned")).installation
				)
				assert.equal(
					alpha(lockText("alpha", "Item")),
					beta(lockText("betagamma", "Item")),
					"one lock text over keys of two lengths reads alike"
				)
				c.note("keys of two lengths alike")
				assert.notEqual(
					alpha(lockText("alpha", "Item")),
					beta(lockText("betagamma", "Items")),
					"a lock text over another relation reads apart"
				)
				c.note("a differing body apart")
				assert.notEqual(
					alpha(lockText("delta", "Item")),
					alpha(lockText("alpha", "Item")),
					"a key of the installation's length that is not its own reads apart from its own"
				)
				assert.notEqual(
					alpha(lockText("delta", "Item")),
					beta(lockText("betagamma", "Item")),
					"a foreign key of alpha's length reads apart from betagamma's own"
				)
				c.note("a foreign key apart")
			}),
		oracle: { kind: "specification", name: "the abstraction's outputs compared as text" },
		kept: [],
		kills: [
			{
				file: "test/support/pg/migrate/support.ts",
				original: "\t\t[spelledKey, spelledMark],\n",
				replacement: "",
				why: "Keys of two lengths spell their lock texts apart: crossing.test's crossed and fresh catalogs differ in every borrow function's body."
			}
		]
	}
)
