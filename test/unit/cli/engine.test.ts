/**
 * The engine's artifact as the command line resolves it (packages/engine/src/index.ts): a packed
 * artifact resolves to its entry, and every change to it after packing (a byte, an execute bit, an added file, a
 * symbolic link) is refused before the entry runs.
 *
 * Oracle: the specification, packages/engine/src/index.ts, artifactDigest.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { packedThenResolved, type Tampering, tamperings } from "#test/unit/cli/engine.fixtures.ts"

/** A packed artifact resolves to its entry, and every change after packing is refused. */
export const aPackedArtifactResolvesAndEveryChangeAfterPackingIsRefused = property.exhaust(
	finite(tamperings),
	{
		needs: {},
		situations: [
			"none",
			"a changed byte",
			"a lost execute bit",
			"an added file",
			"a symbolic link"
		] satisfies ReadonlyArray<Reached<Tampering>>,
		check: (_, c) => (t) => packedThenResolved(t, c),
		oracle: {
			kind: "specification",
			name: "packages/engine/src/index.ts, artifactDigest, the manifest's digest"
		},
		box: "every way an artifact can change after packing, and none",
		kept: [],
		kills: [
			{
				file: "packages/text/src/engine-manifest.ts",
				original: '\t\tfield(f.executable ? "x" : "-")',
				replacement: '\t\tfield("x")',
				why: "A digest blind to the execute bit passes an entry that can no longer run."
			}
		]
	}
)
