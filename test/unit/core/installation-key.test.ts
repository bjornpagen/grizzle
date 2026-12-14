/**
 * The installation key (core/identity.ts InstallationKey, parseInstallationKey, installedSchema), with no database.
 *
 * An installation's key is its one identity, declared in its configuration and never derived from a level: its
 * internals schema is `__grizzle_<key>` and every level installs as `<key>_<conversion>`, the root no different.
 *
 * Properties, each against the specification spelled here apart from the code under test (arkregex over the text):
 * - Keys: a drawn text over lowercase and uppercase letters, digits, `_` and `-`, `pg`, `grizzle`, the empty text, or a
 *   run of `k` at the budget or one byte past it parses exactly when it is `[a-z][a-z0-9]*`, neither `pg` nor
 *   `grizzle`, of at most 63 - |__grizzle_| = 53 bytes, and then as itself, its internals schema `__grizzle_<key>`.
 * - Parted: two drawn (key, level) pairs render `<key>_<conversion>` each, the key the text before its first `_`, so two
 *   pairs render one schema exactly when they are one pair: (a_b, c) and (a, b_c) cannot both spell a_b_c, since no key
 *   holds `_`.
 *
 * Features: a key, an underscore, an uppercase letter, a leading digit, empty, pg, grizzle, a key at the budget, one
 * byte past it; one key, two keys, one level name, a key that leads the other.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	keyCase,
	type KeyFeature,
	keyTextGen,
	pairCase,
	type PairFeature,
	pairGen
} from "#test/unit/core/installation-key.fixtures.ts"

/** The installation key parses a drawn text exactly when it is a lowercase letter, then lowercase letters and digits, neither pg nor grizzle, within 53 bytes, and then as itself. */
export const theInstallationKeyParsesADrawnTextExactlyWhenItIsLowercaseLettersAndDigitsLedByALetterNeitherPgNorGrizzleWithin53Bytes =
	property.explore(keyTextGen, {
		needs: {},
		budget: { floor: 64, steered: 32 },
		situations: [
			"a key",
			"an underscore",
			"an uppercase letter",
			"a leading digit",
			"empty",
			"pg",
			"grizzle",
			"a key at the budget",
			"one byte past the budget"
		] satisfies ReadonlyArray<Reached<KeyFeature>>,
		check: (_, c: Case<KeyFeature>) => (text) => keyCase(text, c),
		oracle: {
			kind: "specification",
			name: "[a-z][a-z0-9]*, neither pg nor grizzle, at most 63 - |__grizzle_| bytes"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/identity.ts",
				original: '	if (key === "pg" || key === internalsWord) {',
				replacement: '	if (key === "pg") {',
				why: "The key grizzle is admitted, which leads its client schemas with grizzle_; the property fails at grizzle."
			},
			{
				file: "packages/engine/src/core/identity.ts",
				original:
					'	if (key === "" || !isLower(key.charAt(0)) || ![...key].every((ch) => isLower(ch) || isAsciiDigit(ch.charCodeAt(0)))) {',
				replacement:
					'	if (key === "" || !isLower(key.charAt(0)) || ![...key].every((ch) => isLower(ch) || ch === "_" || isAsciiDigit(ch.charCodeAt(0)))) {',
				why: "A key holding _ is admitted, so a key no longer ends at its names' first _; the property fails at an underscore."
			}
		]
	})

/** The installation key parted: two drawn installations' levels render one client schema exactly when they are one key and one level, each the key, _ and the level's conversion. */
export const theInstallationKeyPartedTwoLevelsRenderOneClientSchemaExactlyWhenTheyAreOneKeyAndOneLevel =
	property.explore(pairGen, {
		needs: {},
		budget: { floor: 64, steered: 32 },
		situations: [
			"one key",
			"two keys",
			"one level name",
			"a key that leads the other"
		] satisfies ReadonlyArray<Reached<PairFeature>>,
		check: (_, c: Case<PairFeature>) => (pair) => pairCase(pair, c),
		oracle: {
			kind: "specification",
			name: "<key>_<conversion>, the key the text before the first _"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/identity.ts",
				original: "			readable(`${key}_${joined(segments)}`)",
				replacement: "			readable(`${key}${joined(segments)}`)",
				why: "The key and the level are joined with no _, so a and BC, and ab and C, render one schema; the property fails at a key that leads the other."
			}
		]
	})
