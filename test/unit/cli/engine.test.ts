/**
 * The engine's artifact as the command line resolves it (packages/engine/src/index.ts): a packed
 * artifact resolves to its entry, and every change to it after packing (a byte, an execute bit, an added file, a
 * symbolic link) is refused before the entry runs; an engine packed from another compiler source than the one the
 * command line ships beside is never found, refused GZ0934 naming both sources.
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
			"a symbolic link",
			"an engine of another source"
		] satisfies ReadonlyArray<Reached<Tampering>>,
		check: (_, c) => (t) => packedThenResolved(t, c),
		oracle: {
			kind: "specification",
			name: "packages/engine/src/index.ts, artifactDigest, the manifest's digest"
		},
		box: "every way an artifact can change after packing, and none; an engine packed from another compiler source than the command line's (a repin's leftover), never found",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/index.ts",
				original: "\tjoin(root, source, target)",
				replacement: "\tjoin(root, target)",
				why: "An engine directory not keyed by its source: a repin's leftover engine is found and run."
			},
			{
				file: "packages/engine/src/index.ts",
				original: '\t\tfield(f.executable ? "x" : "-")',
				replacement: '\t\tfield("x")',
				why: "A digest blind to the execute bit passes an entry that can no longer run."
			}
		]
	}
)
