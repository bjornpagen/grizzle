import { docsOneShareWorld, worldRaceSuite } from "#test/schedules/worlds/support.ts"

import { caseGen, race } from "#test/schedules/worlds/hidden-share-key.fixtures.ts"

export const writersMeetingAKeyOverFactsOutsideTheirWorldsNeverBreakIt = worldRaceSuite({
	world: docsOneShareWorld,
	space: caseGen,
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
