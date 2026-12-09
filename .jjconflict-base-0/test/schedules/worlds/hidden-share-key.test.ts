import { finite } from "@bjornpagen/testing/gen"
import { docsOneShareWorld, worldRaceExhaustion } from "#test/schedules/worlds/support.ts"

import { caseGen, race } from "#test/schedules/worlds/hidden-share-key.fixtures.ts"

export const writersMeetingAKeyOverFactsOutsideTheirWorldsNeverBreakIt = worldRaceExhaustion({
	world: docsOneShareWorld,
	space: finite(caseGen),
	box: "each pool size, a Db or a direct rival, each end, none to nine words, none or one stored",
	race,
	required: ["ended: commit", "ended: refusal", "overlapping"],
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/ddl/tables.ts",
			original:
				'\t\tdeclareInline(inline, relation, constraint)\n\t\tplans.push({ kind: "inlineKey"',
			replacement: '\t\tplans.push({ kind: "inlineKey"',
			why: "Candidate and range keys are planned but never declared: the key over facts outside the writers' worlds stands nowhere, so two writers meeting it both commit and break it."
		}
	]
})
