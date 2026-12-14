/**
 * A stored derived relation's key's proof records every law it rests on (physical/derived/objects.ts premiseLaws), so
 * dropping that law names the proof it breaks: a key resting on a key law over the relation it reads, an ordinary
 * relation's declared key or a stored derived relation's, records that law. Before, the proof's laws were recovered by
 * inverting the constraint names of the theory's `key` laws alone, so a key resting on a stored derived relation's
 * declared key, a `storedKey` law whose UNIQUE its table holds, recorded no law, and a premise of no recovered law was
 * skipped silently. Every constraint a premise names now resolves through the law model's constraints, or through a
 * lower view's index, or the compile is a defect.
 *
 * The box is proof-laws.fixtures.ts: Upper, each place with its successor, read over Doc or over Placed, a stored
 * relation of Doc's places of a nonnegative value, its key (doc, v) resting on a key law over the relation it reads.
 * Oracle: specification, a proof's laws are the laws of the constraints its premises name.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Option } from "effect"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"
import {
	keyLawOf,
	type Lower,
	lowerCase,
	schemaOf,
	upperKeyProof
} from "#test/unit/derived/proof-laws.fixtures.ts"

type LowerFeature = `over ${Lower}`

/** A derived key's proof records the key law over the relation it reads that it rests on. */
export const aDerivedKeysProofRecordsTheKeyLawItRestsOn = property.exhaust(finite(lowerCase), {
	needs: {},
	situations: ["over Doc", "over Placed"] satisfies ReadonlyArray<Reached<LowerFeature>>,
	check: (_, c: Case<LowerFeature>) => (lower) =>
		Effect.sync(() => {
			const owned = owning(schemaOf(lower))
			const installation = succeeded(
				fixtureInstallation(owned, installOptions(owned, testKey, "pinned")),
				"the installation compiles"
			)
			const law = Option.getOrThrow(keyLawOf(installation, lower))
			assert.deepEqual(
				Option.getOrUndefined(upperKeyProof(installation)),
				[law],
				`Upper's (doc, v) index's proof records the key law over ${lower} it rests on`
			)
			c.note(`over ${lower}`)
		}),
	oracle: {
		kind: "specification",
		name: "a proof's laws are the laws of the constraints its premises name, each once"
	},
	box: "Upper, each place with its successor, read over Doc or over a stored relation of its places, its key (doc, v) resting on a key law over what it reads",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/derived/objects.ts",
			original: "\t\t\t\t\t\tlaws.add(law)\n",
			replacement: "\t\t\t\t\t\tvoid law\n",
			why: "A key constraint's laws are not recorded: Upper's proof over either relation records no law, as before over Placed's declared key."
		}
	]
})
