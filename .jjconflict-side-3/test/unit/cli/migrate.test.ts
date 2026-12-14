/**
 * `grizzle migrate new` and `grizzle plan` against a stand-in engine that keeps the protocol of
 * packages/engine/src/protocol.ts: a first draft writes its folder and snapshot, an unchanged schema drafts nothing and
 * keeps the folder byte for byte, a refused authorization entry prints at its argument, and a plan that drops is
 * breaking.
 *
 * Oracle: the specification, packages/engine/src/protocol.ts and packages/cli/src/migrate.ts.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { drafted, drafts, planned, plans } from "#test/unit/cli/migrate.fixtures.ts"

/** A draft writes its folder whole once, never rewrites it, and a refused entry prints at its argument. */
export const aDraftWritesItsFolderOnceAndARefusedEntryPrintsAtItsArgument = property.exhaust(
	finite(drafts),
	{
		needs: {},
		situations: [
			"a first draft",
			"a draft with nothing changed",
			"a drop naming nothing"
		] satisfies ReadonlyArray<
			Reached<"a first draft" | "a draft with nothing changed" | "a drop naming nothing">
		>,
		check: (_, c) => (d) => drafted(d, c),
		oracle: { kind: "specification", name: "packages/cli/src/migrate.ts migrateNew" },
		box: "a first draft, an unchanged second one, and a refused authorization entry",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/migrate.ts",
				original: '\t\t\tif (m.change.kind === "unchanged") {\n',
				replacement: "\t\t\tif (false) {\n",
				why: "A draft that writes an unchanged installation's folder anyway."
			}
		]
	}
)

/** A plan with nothing dropped passes; one that drops is breaking. */
export const aPlanThatDropsIsBreaking = property.exhaust(finite(plans), {
	needs: {},
	situations: ["nothing dropped", "a drop"] satisfies ReadonlyArray<
		Reached<"nothing dropped" | "a drop">
	>,
	check: (_, c) => (p) => planned(p, c),
	oracle: { kind: "specification", name: "packages/cli/src/migrate.ts plan" },
	box: "a plan with and without a drop",
	kept: [],
	kills: [
		{
			file: "packages/cli/src/migrate.ts",
			original: "\t\tif (b !== undefined) {\n",
			replacement: "\t\tif (false) {\n",
			why: "A plan that passes a breaking verdict."
		}
	]
})
